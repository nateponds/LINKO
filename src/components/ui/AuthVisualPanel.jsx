import { Package, PackageCheck, PackageOpen, Truck } from "lucide-react";

/** A packaging illustration shared by the sign-in and registration screens. */
export default function AuthVisualPanel() {
  return (
    <aside className="auth-visual-panel">
      <div className="auth-visual-top"><PackageCheck size={20} /><span>Business, connected.</span></div>
      <div className="auth-visual-body">
        <h2 className="auth-visual-heading">Good stock.<br />Good business.</h2>
        <p className="auth-visual-description">Find your next wholesale partner. Keep every order moving.</p>
        <div className="auth-parcels" aria-hidden="true">
          <div className="auth-parcel auth-parcel--small"><Package size={64} strokeWidth={1.25} /></div>
          <div className="auth-parcel auth-parcel--medium"><PackageOpen size={112} strokeWidth={1.1} /></div>
          <div className="auth-parcel auth-parcel--large"><PackageCheck size={150} strokeWidth={1} /></div>
          <div className="auth-delivery"><Truck size={24} /><strong>LINKO</strong></div>
        </div>
      </div>
      <div className="auth-visual-bottom"><span>Made for the way you do business.</span><span>&copy; {new Date().getFullYear()} LINKO</span></div>
    </aside>
  );
}
