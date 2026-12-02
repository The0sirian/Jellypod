Pod::Spec.new do |s|
  s.name           = 'JellypodAudio'
  s.version        = '1.0.0'
  s.summary        = 'Gapless playback engine for Jellypod'
  s.description    = 'Plays downloaded files back to back on one AVAudioPlayerNode, so songs follow each other without a gap.'
  s.license        = { :type => 'MIT' }
  s.author         = 'Jellypod'
  s.homepage       = 'https://github.com/The0sirian/Jellypod'
  s.platforms      = { :ios => '15.1' }
  s.swift_version  = '5.9'
  s.source         = { git: '' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'

  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES',
    'SWIFT_COMPILATION_MODE' => 'wholemodule'
  }

  s.source_files = '**/*.{h,m,swift}'
end
