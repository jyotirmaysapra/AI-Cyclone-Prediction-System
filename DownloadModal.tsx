import { Modal } from './Modal';

export function DownloadModal({ onClose }: { onClose: () => void }) {
  return (
    <Modal title="Download project" onClose={onClose}>
      <p>A ZIP of the source code, tests and prebuilt app. Your <code>.env</code> file is never included.</p>
      <a className="primary" href="/api/download-bundle" download="cyclosense.zip">Download cyclosense.zip</a>
    </Modal>
  );
}
