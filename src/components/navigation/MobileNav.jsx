import { NavLink } from "react-router-dom";
import { Boxes, ClipboardList, LayoutDashboard, ShieldCheck, Store, Truck } from "lucide-react";
import { useAuth } from "../../auth/AuthProvider";
import { APP_NAV_ITEMS, ROUTE_ACCESS } from "../../auth/roleAccess";

const items = [
  { name: "Home", link: "/", Icon: Store, end: true },
  { name: "Orders", link: "/orders", Icon: ClipboardList },
  { name: "Inventory", link: "/inventory", Icon: Boxes },
  { name: "Logistics", link: "/logistics", Icon: Truck },
  { name: APP_NAV_ITEMS.find((item) => item.link === "/dashboard").name, link: "/dashboard", Icon: LayoutDashboard },
  { name: APP_NAV_ITEMS.find((item) => item.link === "/courier").name, link: "/courier", Icon: LayoutDashboard },
  { name: APP_NAV_ITEMS.find((item) => item.link === "/admin").name, link: "/admin", Icon: ShieldCheck },
].map((item) => ({ ...item, roles: ROUTE_ACCESS[item.link] }));

function MobileNav() {
  const { hasAnyRole } = useAuth();
  const visibleItems = items.filter((item) => hasAnyRole(item.roles));

  return (
    <nav className="mobile-nav" aria-label="Primary">
      {visibleItems.map(({ name, link, Icon, end }) => (
        <NavLink
          key={name}
          to={link}
          end={end}
          className={({ isActive }) => (isActive ? "active" : undefined)}
        >
          <Icon size={20} />
          <span>{name}</span>
        </NavLink>
      ))}
    </nav>
  );
}

export default MobileNav;
