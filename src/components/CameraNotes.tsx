export default function CameraNotes({ className }: { className: string }) {
  return <div className={className}>
    <strong>Please note:</strong>
    <ul>
      <li>Photo quality may be lower than your phone's native camera, as this experience is designed to capture a disposable-camera feel.</li>
      <li>Internet connection required to join and upload photos.</li>
    </ul>
  </div>;
}
