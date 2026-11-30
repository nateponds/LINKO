import { Headset } from "lucide-react";
import Button from "./Button";
import Modal from "./Modal";
import "./SupportModal.css";

const SUPPORT_HOTLINE = "+63 2 8546-5674";

export default function SupportModal({ open, onClose }) {
  return (
    <Modal
      open={open}
      title="Contact Customer Service"
      onClose={onClose}
      size="sm"
      className="support-modal-box"
      backdropClassName="support-modal-backdrop"
      footer={<Button onClick={onClose}>Close</Button>}
    >
      <div className="support-icon-wrapper">
        <Headset className="support-icon" aria-hidden="true" />
      </div>

      <p className="support-hotline">
        <a href="tel:+63285465674">{SUPPORT_HOTLINE}</a>
      </p>
      <p className="support-blurb">
        Our support team can help you <strong>cancel a parcel</strong>,{" "}
        <strong>redirect a delivery</strong>, or{" "}
        <strong>correct a tracking status</strong>. Available{" "}
        <strong>Mon–Sat, 8AM–6PM PHT</strong>.
      </p>
    </Modal>
  );
}
