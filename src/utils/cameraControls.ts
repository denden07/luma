type CameraControlConstraints = MediaTrackConstraintSet & {
  focusMode?: string;
  torch?: boolean;
  zoom?: number;
};

type CameraTrack = Pick<MediaStreamTrack, 'applyConstraints' | 'getCapabilities' | 'getConstraints'>;

const pendingControls = new WeakMap<CameraTrack, Promise<void>>();

export function applyCameraControls(track: CameraTrack, changes: CameraControlConstraints): Promise<void> {
  const previous = pendingControls.get(track);
  const apply = async () => {
    const constraints = track.getConstraints();
    const advanced = (constraints.advanced ?? []).map(existing => {
      const retained: CameraControlConstraints = { ...existing };
      if (changes.focusMode !== undefined) delete retained.focusMode;
      if (changes.torch !== undefined) delete retained.torch;
      if (changes.zoom !== undefined) delete retained.zoom;
      return retained;
    }).filter(existing => Object.keys(existing).length > 0);
    await track.applyConstraints({ ...constraints, advanced: [...advanced, changes] });
  };
  const update = previous ? previous.then(apply, apply) : apply();
  pendingControls.set(track, update);
  const cleanup = () => {
    if (pendingControls.get(track) === update) pendingControls.delete(track);
  };
  void update.then(cleanup, cleanup);
  return update;
}

export async function enableContinuousAutofocus(track: CameraTrack): Promise<void> {
  try {
    if (typeof track.getCapabilities !== 'function') return;
    const capabilities: MediaTrackCapabilities & { focusMode?: string[] } = track.getCapabilities();
    if (capabilities.focusMode?.includes('continuous')) {
      await applyCameraControls(track, { focusMode: 'continuous' });
    }
  } catch (error) {
    console.warn('[Camera] Continuous autofocus could not be enabled:', error);
  }
}
