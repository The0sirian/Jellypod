import { activeSkin } from '../src/skins';

/** The whole signed-in app is drawn by the skin in use. */
export default function Home() {
  const { Root } = activeSkin();
  return <Root />;
}
