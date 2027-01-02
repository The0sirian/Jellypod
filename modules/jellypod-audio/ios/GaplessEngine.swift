import AVFoundation
import MediaPlayer
import UIKit

/// Plays local audio files back to back on one AVAudioPlayerNode. The next file is scheduled on the node while the
/// current one is still playing, so one follows the other sample by sample: no gap, and the encoder padding that
/// AVQueuePlayer leaves in MP3 and AAC files is trimmed by AVAudioFile.
///
/// All state lives on the serial queue `q`. Completion callbacks (they arrive on an audio thread) hop onto it, and
/// every callback carries the `generation` it was scheduled in: stopping the node fires the callbacks of everything
/// it cancelled, and those must not be taken for songs that finished.
final class GaplessEngine: NSObject {
  // Callbacks to JavaScript (set by the module).
  var onStatus: (([String: Any?]) -> Void)?
  var onTrackChanged: ((Int, Int) -> Void)?
  var onRemote: ((String, Double) -> Void)?

  private let q = DispatchQueue(label: "jellypod.gapless", qos: .userInitiated)
  private let engine = AVAudioEngine()
  private let node = AVAudioPlayerNode()
  /// Between the node and the mixer, for another tuning: speed changes pitch along with it, pitch keeps the speed.
  private let speed = AVAudioUnitVarispeed()
  private let pitch = AVAudioUnitTimePitch()
  private let reverb = AVAudioUnitReverb()
  private var reverbOn = false
  private var attached = false
  private var connectedFormat: AVAudioFormat?

  /// The queue as the app has it: file URLs, item k is queue item k.
  private var urls: [URL] = []
  private var files: [Int: AVAudioFile] = [:]

  /// A stretch of a file handed to the node. `base` is how many frames were scheduled before it since the last stop,
  /// which is where the node's own sample clock stands when this stretch starts.
  private struct Entry {
    let index: Int
    let startFrame: AVAudioFramePosition
    let frames: AVAudioFramePosition
    let base: Int64
  }
  private var scheduled: [Entry] = []
  private var scheduledFrames: Int64 = 0
  private var generation = 0

  private var current = 0
  private var loopSingle = false
  private var wantsPlaying = false
  private var heldTime: Double = 0
  private var lastTime: Double = 0
  private var interrupted = false
  private var observing = false
  private var timer: DispatchSourceTimer?

  // Lock screen
  private var nowPlayingActive = false
  private var title = ""
  private var artist = ""
  private var album = ""
  private var artwork: MPMediaItemArtwork?
  private var artworkToken = 0
  private var remoteTargets: [(MPRemoteCommand, Any)] = []

  // MARK: - queue

  func add(_ path: String) {
    q.async {
      self.urls.append(GaplessEngine.url(from: path))
      self.fill()
    }
  }

  /// JavaScript only ever removes from the end (it trims what is prepared behind the playing song).
  func remove(_ index: Int) {
    q.async {
      guard index >= 0, index < self.urls.count else { return }
      let wasScheduled = self.scheduled.contains { $0.index >= index }
      self.urls.remove(at: index)
      // The files are kept by queue position, which has just changed from here on.
      self.files = self.files.filter { $0.key < index }
      if wasScheduled { self.rescheduleFromCurrent() }
    }
  }

  func clear() {
    q.async {
      self.generation += 1
      if self.attached { self.node.stop() }
      self.scheduled.removeAll()
      self.scheduledFrames = 0
      self.urls.removeAll()
      self.files.removeAll()
      self.current = 0
      self.heldTime = 0
      self.lastTime = 0
      self.wantsPlaying = false
      self.stopTimer()
    }
  }

  func setLoop(_ mode: String) {
    q.async {
      let single = mode == "single"
      if single != self.loopSingle {
        self.loopSingle = single
        if self.scheduled.count > 1 { self.rescheduleFromCurrent() } else { self.fill() }
      }
    }
  }

  func setVolume(_ volume: Double) {
    engine.mainMixerNode.outputVolume = Float(max(0, min(1, volume)))
  }

  func setTuning(rate: Double, cents: Double, reverb on: Bool) {
    q.async {
      self.reverbOn = on
      self.reverb.bypass = !on
      self.speed.rate = Float(rate)
      self.pitch.pitch = Float(cents)
      self.pitch.bypass = cents == 0
      self.refreshNowPlaying()
    }
  }

  // MARK: - transport

  func play() {
    q.async { self.startPlayback() }
  }

  func pause() {
    q.async { self.pauseNow() }
  }

  func next() {
    q.async { self.jump(to: self.current + 1) }
  }

  func skipTo(_ index: Int) {
    q.async { self.jump(to: index) }
  }

  func seek(_ seconds: Double) {
    q.async {
      guard let f = self.file(at: self.current) else { return }
      let rate = f.processingFormat.sampleRate
      let limit = max(0, Double(f.length) / rate - 0.05)
      let frame = AVAudioFramePosition(max(0, min(seconds, limit)) * rate)
      self.startItem(self.current, frame: frame, play: self.wantsPlaying)
      self.emitStatus()
      self.refreshNowPlaying()
    }
  }

  func currentTime() -> Double {
    return q.sync { self.computeTime() }
  }

  func isPlaying() -> Bool {
    return q.sync { self.wantsPlaying && self.node.isPlaying }
  }

  private func jump(to index: Int) {
    guard index >= 0, index < urls.count else { return }
    let previous = current
    startItem(index, frame: 0, play: wantsPlaying)
    if previous != index { onTrackChanged?(previous, index) }
    emitStatus()
    refreshNowPlaying()
  }

  private func startPlayback() {
    wantsPlaying = true
    activateSession()
    if scheduled.isEmpty {
      // Nothing is queued on the node (the queue ended, or it was interrupted): carry on from the held position.
      let rate = file(at: current)?.processingFormat.sampleRate ?? 0
      startItem(current, frame: AVAudioFramePosition(heldTime * rate), play: false)
    }
    startEngineIfNeeded()
    // (Playing a node whose engine isn't running raises an exception, which would end the app.)
    if engine.isRunning && !node.isPlaying { node.play() }
    startTimer()
    emitStatus()
    refreshNowPlaying()
  }

  /// Brings the sound down over about 20 ms before it is cut off: stopping mid-wave is heard as a click.
  private func fadeOut() {
    guard attached, engine.isRunning, node.isPlaying else { return }
    for step in stride(from: 4, through: 0, by: -1) {
      node.volume = Float(step) / 5
      Thread.sleep(forTimeInterval: 0.004)
    }
  }

  private func pauseNow() {
    heldTime = computeTime()
    lastTime = heldTime
    wantsPlaying = false
    fadeOut()
    if attached {
      node.pause()
      node.volume = 1
    }
    // The engine too: while it runs (even silently) Control Centre believes music is playing and flips back to "pause".
    engine.pause()
    stopTimer()
    emitStatus()
    refreshNowPlaying()
  }

  // MARK: - scheduling

  private static func url(from path: String) -> URL {
    if let url = URL(string: path), url.scheme != nil { return url }
    return URL(fileURLWithPath: path)
  }

  private func file(at index: Int) -> AVAudioFile? {
    if let f = files[index] { return f }
    guard index >= 0, index < urls.count else { return nil }
    do {
      let f = try AVAudioFile(forReading: urls[index])
      files[index] = f
      return f
    } catch {
      emitError("Could not open the file: \(error.localizedDescription)")
      return nil
    }
  }

  private func sameLayout(_ a: AVAudioFormat, _ b: AVAudioFormat) -> Bool {
    return a.sampleRate == b.sampleRate && a.channelCount == b.channelCount
  }

  /// Connects the player node with this file format. Scheduling a file of another format than the connection raises an
  /// exception, so a change of format only ever happens here, with nothing scheduled.
  private func reconnect(_ format: AVAudioFormat) {
    if !attached {
      engine.attach(node)
      engine.attach(speed)
      engine.attach(pitch)
      engine.attach(reverb)
      reverb.loadFactoryPreset(.largeHall)
      reverb.wetDryMix = 30
      reverb.bypass = !reverbOn
      pitch.bypass = pitch.pitch == 0
      attached = true
    } else {
      node.stop()
      engine.disconnectNodeOutput(node)
      engine.disconnectNodeOutput(speed)
      engine.disconnectNodeOutput(pitch)
      engine.disconnectNodeOutput(reverb)
    }
    engine.connect(node, to: speed, format: format)
    engine.connect(speed, to: pitch, format: format)
    // The reverb unit can't be counted on to take a mono connection (a refused one crashes the app): stereo only.
    if format.channelCount == 2 {
      engine.connect(pitch, to: reverb, format: format)
      engine.connect(reverb, to: engine.mainMixerNode, format: format)
    } else {
      engine.connect(pitch, to: engine.mainMixerNode, format: format)
    }
    connectedFormat = format
    observeNotifications()
    startEngineIfNeeded()
  }

  private func startEngineIfNeeded() {
    if engine.isRunning { return }
    activateSession()
    engine.prepare()
    do {
      try engine.start()
    } catch {
      emitError("Could not start the audio engine: \(error.localizedDescription)")
    }
  }

  private func schedule(_ index: Int, _ file: AVAudioFile, from startFrame: AVAudioFramePosition) {
    let remaining = max(0, file.length - startFrame)
    guard remaining > 0 else { return }
    let entry = Entry(index: index, startFrame: startFrame, frames: remaining, base: scheduledFrames)
    scheduled.append(entry)
    scheduledFrames += remaining
    let gen = generation
    let base = entry.base
    node.scheduleSegment(
      file,
      startingFrame: startFrame,
      frameCount: AVAudioFrameCount(remaining),
      at: nil,
      completionCallbackType: .dataPlayedBack
    ) { [weak self] _ in
      self?.q.async {
        self?.entryFinished(gen: gen, index: index, base: base)
      }
    }
  }

  /// How long before the end of the playing song the next one is handed to the node. Something already on the node
  /// can only be taken back by stopping it (an audible cut), so a change of shuffle or repeat must not find it there.
  private let prepareSeconds = 6.0

  /// Keeps the node supplied with the playing song and, near its end, the one after it.
  private func fill() {
    while scheduled.count < 2 {
      if !scheduled.isEmpty && durationOfCurrent() - computeTime() > prepareSeconds { break }
      let next: Int
      if let last = scheduled.last {
        next = loopSingle ? last.index : last.index + 1
      } else {
        next = current
      }
      guard next >= 0, next < urls.count else { return }
      guard let f = file(at: next) else { return }
      if let connected = connectedFormat {
        if !sameLayout(connected, f.processingFormat) {
          // Another sample rate or channel count: it can't be scheduled behind the playing song. It starts when that
          // one ends (a very small gap, only at such a change).
          if scheduled.isEmpty { reconnect(f.processingFormat) } else { return }
        }
      } else {
        reconnect(f.processingFormat)
      }
      schedule(next, f, from: 0)
    }
    pruneFiles()
  }

  private func pruneFiles() {
    let keep = Set(scheduled.map { $0.index } + [current])
    files = files.filter { keep.contains($0.key) }
  }

  /// Starts a song from a frame: everything on the node is dropped first.
  private func startItem(_ index: Int, frame: AVAudioFramePosition, play: Bool) {
    generation += 1
    fadeOut()
    if attached {
      node.stop()
      node.volume = 1
    }
    scheduled.removeAll()
    scheduledFrames = 0
    current = index
    guard let f = file(at: index) else {
      wantsPlaying = false
      return
    }
    if connectedFormat == nil || !sameLayout(connectedFormat!, f.processingFormat) {
      reconnect(f.processingFormat)
    }
    startEngineIfNeeded()
    let start = max(0, min(frame, max(0, f.length - 1)))
    heldTime = Double(start) / f.processingFormat.sampleRate
    lastTime = heldTime
    schedule(index, f, from: start)
    fill()
    if play {
      wantsPlaying = true
      if engine.isRunning && !node.isPlaying { node.play() }
      startTimer()
    } else if !wantsPlaying {
      engine.pause()
    }
  }

  private func rescheduleFromCurrent() {
    guard !urls.isEmpty, let f = file(at: current) else { return }
    let frame = AVAudioFramePosition(computeTime() * f.processingFormat.sampleRate)
    startItem(current, frame: frame, play: wantsPlaying)
  }

  /// The song at the head of the node finished playing.
  private func entryFinished(gen: Int, index: Int, base: Int64) {
    guard gen == generation, let head = scheduled.first, head.index == index, head.base == base else { return }
    scheduled.removeFirst()
    let previous = current
    if let following = scheduled.first {
      // Already playing: it was scheduled right behind the one that ended.
      current = following.index
      heldTime = 0
      fill()
      if current != previous { onTrackChanged?(previous, current) }
      emitStatus()
      refreshNowPlaying()
      return
    }
    let nextIndex = loopSingle ? index : index + 1
    if nextIndex < urls.count {
      // It could not be scheduled ahead (another format): continue with it now.
      startItem(nextIndex, frame: 0, play: wantsPlaying)
      if nextIndex != previous { onTrackChanged?(previous, nextIndex) }
      emitStatus()
      refreshNowPlaying()
    } else {
      // End of the queue.
      wantsPlaying = false
      heldTime = 0
      lastTime = 0
      node.pause()
      stopTimer()
      emitStatus(didFinish: true)
      refreshNowPlaying()
    }
  }

  // MARK: - time and status

  private func computeTime() -> Double {
    guard node.isPlaying, let head = scheduled.first,
          let nodeTime = node.lastRenderTime,
          let playerTime = node.playerTime(forNodeTime: nodeTime) else {
      return heldTime
    }
    let rate = playerTime.sampleRate
    guard rate > 0 else { return heldTime }
    let played = Double(playerTime.sampleTime - head.base) / rate
    let start = Double(head.startFrame) / rate
    let end = Double(head.startFrame + head.frames) / rate
    // Kept: when iOS stops the node (a call, Siri) it can no longer be asked, and this is where to carry on.
    heldTime = max(0, min(start + max(0, played), end))
    return heldTime
  }

  private func durationOfCurrent() -> Double {
    guard let f = file(at: current) else { return 0 }
    return Double(f.length) / f.processingFormat.sampleRate
  }

  private func emitStatus(didFinish: Bool = false) {
    lastTime = computeTime()
    onStatus?([
      "currentIndex": current,
      "currentTime": lastTime,
      "duration": durationOfCurrent(),
      "playing": wantsPlaying && node.isPlaying,
      "isBuffering": false,
      "didJustFinish": didFinish,
    ])
  }

  private func emitError(_ message: String) {
    onStatus?([
      "currentIndex": current,
      "currentTime": lastTime,
      "duration": 0,
      "playing": false,
      "isBuffering": false,
      "didJustFinish": false,
      "error": message,
    ])
  }

  private func startTimer() {
    if timer != nil { return }
    let t = DispatchSource.makeTimerSource(queue: q)
    t.schedule(deadline: .now() + 0.2, repeating: 0.2)
    t.setEventHandler { [weak self] in
      if let self = self, !self.scheduled.isEmpty { self.fill() }
      self?.emitStatus()
    }
    timer = t
    t.resume()
  }

  private func stopTimer() {
    timer?.cancel()
    timer = nil
  }

  // MARK: - audio session, interruptions

  private func activateSession() {
    let session = AVAudioSession.sharedInstance()
    do {
      // Re-asserted on every start: the clicker sound may have switched the category to mixing in the meantime.
      try session.setCategory(.playback, mode: .default, options: [])
      try session.setActive(true)
    } catch {
      emitError("Could not activate the audio session: \(error.localizedDescription)")
    }
  }

  private func observeNotifications() {
    if observing { return }
    observing = true
    let center = NotificationCenter.default
    center.addObserver(self, selector: #selector(handleInterruption(_:)), name: AVAudioSession.interruptionNotification, object: nil)
    center.addObserver(self, selector: #selector(handleRouteChange(_:)), name: AVAudioSession.routeChangeNotification, object: nil)
    center.addObserver(self, selector: #selector(handleConfigurationChange(_:)), name: .AVAudioEngineConfigurationChange, object: engine)
  }

  @objc private func handleInterruption(_ notification: Notification) {
    let typeNumber = notification.userInfo?[AVAudioSessionInterruptionTypeKey] as? UInt
    let optionValue = notification.userInfo?[AVAudioSessionInterruptionOptionKey] as? UInt
    guard let rawType = typeNumber, let type = AVAudioSession.InterruptionType(rawValue: rawType) else { return }
    q.async {
      if type == .began {
        self.suspend()
      } else if self.interrupted {
        self.interrupted = false
        let options = AVAudioSession.InterruptionOptions(rawValue: optionValue ?? 0)
        // iOS doesn't always ask for a resume after a declined or ended call: also resume when nothing else is playing.
        if options.contains(.shouldResume) || !AVAudioSession.sharedInstance().isOtherAudioPlaying {
          self.resumeAfterInterruption(triesLeft: 5)
        }
      }
    }
  }

  /// Right after a call the session can't always be taken back yet, so this tries a few times.
  private func resumeAfterInterruption(triesLeft: Int) {
    // The user (or something else) already started or cleared it.
    guard !wantsPlaying, !urls.isEmpty else { return }
    do {
      try AVAudioSession.sharedInstance().setActive(true)
    } catch {
      if triesLeft > 1 {
        q.asyncAfter(deadline: .now() + 1) { self.resumeAfterInterruption(triesLeft: triesLeft - 1) }
      }
      return
    }
    startPlayback()
  }

  /// A call or Siri took the audio: pause, and drop what is on the node (iOS may have thrown it away already).
  private func suspend() {
    if wantsPlaying { interrupted = true }
    pauseNow()
    generation += 1
    if attached { node.stop() }
    scheduled.removeAll()
    scheduledFrames = 0
  }

  @objc private func handleRouteChange(_ notification: Notification) {
    let reasonNumber = notification.userInfo?[AVAudioSessionRouteChangeReasonKey] as? UInt
    guard let rawReason = reasonNumber, let reason = AVAudioSession.RouteChangeReason(rawValue: rawReason) else { return }
    // Headphones unplugged: stop, like every music player.
    if reason == .oldDeviceUnavailable {
      q.async { self.pauseNow() }
    }
  }

  /// Bluetooth or AirPlay connecting (and similar) stops the engine and drops what was scheduled: start again from where it was.
  @objc private func handleConfigurationChange(_ notification: Notification) {
    q.async {
      let wasPlaying = self.wantsPlaying
      guard !self.urls.isEmpty, let f = self.file(at: self.current) else { return }
      // During a call the engine can't be started; trying reports an error, and the app then restarts the song.
      if wasPlaying && (try? AVAudioSession.sharedInstance().setActive(true)) == nil {
        self.connectedFormat = nil
        self.suspend()
        return
      }
      if self.interrupted { self.connectedFormat = nil; return }
      let frame = AVAudioFramePosition(self.lastTime * f.processingFormat.sampleRate)
      self.connectedFormat = nil
      self.startItem(self.current, frame: frame, play: wasPlaying)
      self.emitStatus()
    }
  }

  // MARK: - lock screen and Control Centre

  func setNowPlayingActive(_ active: Bool) {
    q.async {
      self.nowPlayingActive = active
      DispatchQueue.main.async {
        if active {
          self.registerRemoteCommands()
        } else {
          self.unregisterRemoteCommands()
          MPNowPlayingInfoCenter.default().nowPlayingInfo = nil
        }
      }
      if active { self.refreshNowPlaying() }
    }
  }

  func setNowPlaying(title: String, artist: String, album: String, artworkUrl: String?) {
    q.async {
      self.title = title
      self.artist = artist
      self.album = album
      self.artwork = nil
      self.artworkToken += 1
      let token = self.artworkToken
      self.refreshNowPlaying()
      self.loadArtwork(artworkUrl, token: token)
    }
  }

  private func loadArtwork(_ urlString: String?, token: Int) {
    guard let urlString = urlString, let url = URL(string: urlString) else { return }
    URLSession.shared.dataTask(with: url) { [weak self] data, _, _ in
      guard let data = data, let image = UIImage(data: data) else { return }
      let art = MPMediaItemArtwork(boundsSize: image.size) { _ in image }
      self?.q.async { [weak self] in
        guard let self = self, self.artworkToken == token else { return }
        self.artwork = art
        self.refreshNowPlaying()
      }
    }.resume()
  }

  /// The title, the length and the position: with these (and not marked as a live stream) the lock screen shows a progress bar.
  private func refreshNowPlaying() {
    guard nowPlayingActive else { return }
    var info: [String: Any] = [
      MPMediaItemPropertyTitle: title,
      MPMediaItemPropertyArtist: artist,
      MPMediaItemPropertyAlbumTitle: album,
      MPMediaItemPropertyPlaybackDuration: durationOfCurrent(),
      MPNowPlayingInfoPropertyElapsedPlaybackTime: computeTime(),
      MPNowPlayingInfoPropertyPlaybackRate: (wantsPlaying && node.isPlaying) ? Double(speed.rate) : 0.0,
      MPNowPlayingInfoPropertyMediaType: MPNowPlayingInfoMediaType.audio.rawValue,
      MPNowPlayingInfoPropertyIsLiveStream: false,
    ]
    if let art = artwork { info[MPMediaItemPropertyArtwork] = art }
    DispatchQueue.main.async {
      MPNowPlayingInfoCenter.default().nowPlayingInfo = info
    }
  }

  /// Play and pause are handled here at once; next, previous and scrubbing go to JavaScript, which knows the queue.
  private func registerRemoteCommands() {
    if !remoteTargets.isEmpty { return }
    let center = MPRemoteCommandCenter.shared()
    center.playCommand.isEnabled = true
    center.pauseCommand.isEnabled = true
    center.togglePlayPauseCommand.isEnabled = true
    center.nextTrackCommand.isEnabled = true
    center.previousTrackCommand.isEnabled = true
    center.changePlaybackPositionCommand.isEnabled = true

    let play = center.playCommand.addTarget { [weak self] _ in
      self?.play()
      return .success
    }
    let pause = center.pauseCommand.addTarget { [weak self] _ in
      self?.pause()
      return .success
    }
    let toggle = center.togglePlayPauseCommand.addTarget { [weak self] _ in
      self?.q.async {
        if let self = self {
          if self.wantsPlaying { self.pauseNow() } else { self.startPlayback() }
        }
      }
      return .success
    }
    let next = center.nextTrackCommand.addTarget { [weak self] _ in
      self?.onRemote?("next", 0)
      return .success
    }
    let previous = center.previousTrackCommand.addTarget { [weak self] _ in
      self?.onRemote?("previous", 0)
      return .success
    }
    let seek = center.changePlaybackPositionCommand.addTarget { [weak self] event in
      if let event = event as? MPChangePlaybackPositionCommandEvent {
        self?.onRemote?("seek", event.positionTime)
      }
      return .success
    }
    remoteTargets = [
      (center.playCommand, play),
      (center.pauseCommand, pause),
      (center.togglePlayPauseCommand, toggle),
      (center.nextTrackCommand, next),
      (center.previousTrackCommand, previous),
      (center.changePlaybackPositionCommand, seek),
    ]
  }

  private func unregisterRemoteCommands() {
    for (command, target) in remoteTargets {
      command.removeTarget(target)
    }
    remoteTargets.removeAll()
  }
}
