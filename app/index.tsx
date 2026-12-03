import { useActiveSkin } from '../src/skins';

/** The chosen skin. */
export default function Home() {
  const { Root } = useActiveSkin();
  return <Root />;
}
