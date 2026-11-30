import { type AudioInput, InputError, type InputDevice } from "./input";

type Opener = {
  openInput: (o: { deviceId: string | null }) => Promise<AudioInput>;
  listInputs: () => Promise<InputDevice[]>;
};

/**
 * Opens the saved input. Browsers may hand out new device ids, so when the id is unknown the default device is
 * opened first (that grants access and reveals names), then the saved name is looked up. fallbackLabel is set
 * when the saved device could not be found at all. input is null when the page was left meanwhile (any stream
 * opened on the way is closed). Errors are InputError.
 */
export async function openSaved(
  d: Opener,
  cfg: { deviceId: string | null; deviceLabel: string | null },
  isDisposed: () => boolean,
): Promise<{ input: AudioInput | null; fallbackLabel: string | null }> {
  let inp: AudioInput;
  let fallbackLabel: string | null = null;
  try {
    inp = await d.openInput({ deviceId: cfg.deviceId });
  } catch (e) {
    if (!(e instanceof InputError && e.kind === "notFound" && cfg.deviceId)) throw e;
    if (isDisposed()) return { input: null, fallbackLabel: null };
    inp = await d.openInput({ deviceId: null });
    const want = cfg.deviceLabel;
    const match = want && inp.deviceLabel !== want && !isDisposed() ? (await d.listInputs().catch(() => [])).find((x) => x.label === want) : undefined;
    if (match && !isDisposed()) {
      inp.close();
      inp = await d.openInput({ deviceId: match.deviceId });
    } else if (inp.deviceLabel !== want) fallbackLabel = want ?? cfg.deviceId;
  }
  if (isDisposed()) {
    inp.close(); // the page was left while the browser asked for permission
    return { input: null, fallbackLabel: null };
  }
  return { input: inp, fallbackLabel };
}
