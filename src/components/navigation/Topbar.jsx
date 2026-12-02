import { useEffect, useState } from "react";
import {
  ArrowLeft,
  Bell,
  ChevronLeft,
  ChevronRight,
  LogOut,
  Mail,
  MailOpen,
  Menu,
  Package,
  ShoppingCart,
  Settings,
  Star,
  TriangleAlert,
  User,
} from "lucide-react";

import { Link, useLocation, useSearchParams } from "react-router-dom";
import { useAuth } from "../../auth/AuthProvider";
import { useCart } from "../../context/CartProvider";
import { APP_NAV_ITEMS, formatRoleLabel, primaryRole, redirectPathForRoles, ROUTE_ACCESS } from "../../auth/roleAccess";
import BusinessSwitcher from "./BusinessSwitcher";
import ConfirmDialog from "../ui/ConfirmDialog";
import { apiGet, apiSend } from "../../lib/api";

function getIconForType(type) {
  if (type === "warning") return TriangleAlert;
  if (type === "success") return Star;
  return Package;
}

// Opens the caller-supplied cart surface, or falls back to the /cart page.
function CartButton({ count, onOpenCart }) {
  const label = `Cart, ${count} item${count === 1 ? "" : "s"}`;
  const content = (
    <>
      <ShoppingCart size={16} />
      {count > 0 && <span className="notif-badge">{count}</span>}
    </>
  );
  return onOpenCart ? (
    <button type="button" className="icon-action" title="Cart" aria-label={label} onClick={onOpenCart}>
      {content}
    </button>
  ) : (
    <Link to="/cart" className="icon-action" title="Cart" aria-label={label}>
      {content}
    </Link>
  );
}

function isUnder(pathname, path) {
  return pathname === path || pathname.startsWith(`${path}/`);
}

// "Marketplace" stays highlighted across discovery, storefronts, and the cart.
const HEADER_LINKS = [
  { to: "/", label: "Marketplace", matches: (pathname) => pathname === "/" || isUnder(pathname, "/suppliers") || isUnder(pathname, "/cart") },
  { to: "/orders", label: "Orders", matches: (pathname) => isUnder(pathname, "/orders"), buyerOnly: true },
  { to: "/invoices", label: "Invoices", matches: (pathname) => isUnder(pathname, "/invoices"), buyerOnly: true },
];

function Topbar({ showSearch = false, workspaceNavigation = false, SearchComponent, onOpenCart }) {
  const [openPanel, setOpenPanel] = useState(null);
  const [notifications, setNotifications] = useState([]);
  const [notificationPage, setNotificationPage] = useState(1);
  const [isMailHovered, setIsMailHovered] = useState(false);
  const [confirmLogout, setConfirmLogout] = useState(false);
  const NOTIFICATIONS_PER_PAGE = 5;
  const currentNotifPage = Math.min(notificationPage, Math.max(1, Math.ceil(notifications.length / NOTIFICATIONS_PER_PAGE)));
  const [searchParams] = useSearchParams();
  const { pathname } = useLocation();
  const {
    user,
    businesses,
    activeBusiness,
    activeRoles,
    logout,
    hasAnyRole,
    isAdmin,
  } = useAuth();
  const { count: cartCount } = useCart();
  const isSeller = hasAnyRole(ROUTE_ACCESS["/dashboard"]);
  // Wholesalers manage orders and invoices from their seller workspace, so in
  // marketplace mode they get one way back there instead of those links.
  const navLinks = HEADER_LINKS.filter((link) => !(isSeller && link.buyerOnly) && hasAnyRole(ROUTE_ACCESS[link.to]));
  const displayName = user?.full_name || user?.email || "LINKO User";
  const displayBusiness = activeBusiness?.business_name || "No business assigned";
  const displayRole =
    isAdmin
      ? formatRoleLabel("platform_admin")
      : activeRoles.map(formatRoleLabel).join(", ") || "Member";
  const badgeRole = primaryRole(user, activeRoles);
  // Shortened badge labels; formatRoleLabel stays canonical for use elsewhere.
  const BADGE_LABELS = { logistics_coordinator: "Logistics", platform_admin: "Admin", wholesaler: "Seller" };
  const badgeLabel = BADGE_LABELS[badgeRole] ?? formatRoleLabel(badgeRole);
  const avatarLetter = displayName.charAt(0).toUpperCase();

  function requestLogoutConfirmation() {
    setOpenPanel(null);
    setConfirmLogout(true);
  }

  function cancelLogoutConfirmation() {
    setConfirmLogout(false);
  }

  async function handleLogout() {
    setOpenPanel(null);
    // AuthProvider.logout lands on a clean /login (session cleared in the
    // same render batch), so no duplicate navigate is needed here.
    await logout();
  }

  useEffect(() => {
    if (!openPanel) {
      return undefined;
    }

    function close() {
      setOpenPanel(null);
    }

    function handleKey(event) {
      if (event.key === "Escape") {
        close();
      }
    }

    document.addEventListener("click", close);
    document.addEventListener("keydown", handleKey);

    return () => {
      document.removeEventListener("click", close);
      document.removeEventListener("keydown", handleKey);
    };
  }, [openPanel]);

  useEffect(() => {
    let cancelled = false;
    async function loadNotifs() {
      try {
        const data = await apiGet("/api/notifications");
        if (!cancelled && Array.isArray(data)) {
          setNotifications(data);
        }
      } catch {
        // ignore
      }
    }
    if (!user)
      return () => {
        cancelled = true;
      };
    loadNotifs();
    const intervalId = setInterval(loadNotifs, 30000);
    return () => {
      cancelled = true;
      clearInterval(intervalId);
    };
  }, [user]);

  async function markAsRead(id) {
    try {
      await apiSend(`/api/notifications/${id}/read`, { method: "PATCH" });
      setNotifications((prev) => prev.filter((n) => n.notification_id !== id));
    } catch (err) {
      console.error(err);
    }
  }

  async function clearAllNotifications(event) {
    event.stopPropagation();
    try {
      await apiSend(`/api/notifications/read-all`, { method: "PATCH" });
      setNotifications([]);
      setNotificationPage(1);
    } catch (err) {
      console.error(err);
    }
  }

  function togglePanel(event, name) {
    event.stopPropagation();
    setOpenPanel((current) => (current === name ? null : name));
  }

  return (
    <>
      <header className={`header-nav${workspaceNavigation ? "" : " header-nav--marketplace"}`}>
        <Link to={redirectPathForRoles(activeRoles, isAdmin)} className="logo">
          <span>LINK<span className="logo-accent">O</span></span>
          {badgeRole && <span className={`role-badge role-badge-${badgeRole}`}>{badgeLabel}</span>}
        </Link>
        {businesses.length > 1 && (
          <div className="header-business-switcher">
            <BusinessSwitcher />
          </div>
        )}
        {!workspaceNavigation && isSeller && (
          <Link to="/dashboard" className="header-workspace-link">
            <ArrowLeft size={15} aria-hidden="true" />
            Seller Workspace
          </Link>
        )}
        {showSearch && SearchComponent && (
          <SearchComponent key={searchParams.get("q") ?? ""} />
        )}
        {!workspaceNavigation && navLinks.length > 0 && (
          <nav className="header-links" aria-label="Marketplace">
            {navLinks.map((link) => {
              const active = link.matches(pathname);
              return (
                <Link key={link.to} to={link.to} className={active ? "active" : undefined} aria-current={active ? "page" : undefined}>
                  {link.label}
                </Link>
              );
            })}
          </nav>
        )}
        <div className="header-actions">
          {hasAnyRole(ROUTE_ACCESS["/cart"]) && <CartButton count={cartCount} onOpenCart={onOpenCart} />}
          <div className="dropdown-anchor">
            <button
              className="icon-action"
              title="Notifications"
              aria-label={`Notifications (${notifications.length} unread)`}
              aria-expanded={openPanel === "notifications"}
              onClick={(event) => togglePanel(event, "notifications")}
            >
              <Bell size={16} />
              {notifications.length > 0 && (
                <span className="notif-badge">{notifications.length}</span>
              )}
            </button>
            <div
              className={`dropdown-panel animated ${openPanel === "notifications" ? "open" : ""}`}
              onClick={(event) => event.stopPropagation()}
            >
                <div className="dropdown-head dropdown-head--split">
                  <span>Notifications</span>
                  {notifications.length > 0 && (
                    <button
                      type="button"
                      className="icon-action notif-icon-action notif-icon-action--compact"
                      onClick={clearAllNotifications}
                      onMouseEnter={() => setIsMailHovered(true)}
                      onMouseLeave={() => setIsMailHovered(false)}
                      title="Mark as Read All"
                      aria-label="Mark all notifications as read"
                    >
                      {isMailHovered ? <MailOpen size={16} className="notif-mail-open" /> : <Mail size={16} />}
                    </button>
                  )}
                </div>
                <ul className="notif-list">
                  {notifications.length === 0 ? (
                    <li className="notif-empty">
                      No new notifications
                    </li>
                  ) : (
                    <>
                      {notifications
                        .slice(
                          (currentNotifPage - 1) * NOTIFICATIONS_PER_PAGE,
                          currentNotifPage * NOTIFICATIONS_PER_PAGE
                        )
                        .map((n) => {
                          const Icon = getIconForType(n.type);
                          return (
                            <li key={n.notification_id} className="notif-row">
                              <button type="button" className="notif-read-button" onClick={() => markAsRead(n.notification_id)}>
                                <span className="notif-icon"><Icon size={16} aria-hidden="true" /></span>
                                <span className="notif-copy">
                                  <span className="notif-text">{n.message}</span>
                                  <span className="notif-time">{new Date(n.created_at).toLocaleDateString()}</span>
                                </span>
                              </button>
                            </li>
                          );
                        })}
                      {notifications.length > NOTIFICATIONS_PER_PAGE && (
                        <li
                          className="notif-pagination"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <button
                            type="button"
                            className="icon-action notif-icon-action notif-icon-action--compact"
                            disabled={currentNotifPage === 1}
                            aria-label="Previous notifications"
                            onClick={() => setNotificationPage(currentNotifPage - 1)}
                          >
                            <ChevronLeft size={16} />
                          </button>
                          <span className="notif-pagination__status">
                            {currentNotifPage} / {Math.ceil(notifications.length / NOTIFICATIONS_PER_PAGE)}
                          </span>
                          <button
                            type="button"
                            className="icon-action notif-icon-action notif-icon-action--compact"
                            disabled={currentNotifPage === Math.ceil(notifications.length / NOTIFICATIONS_PER_PAGE)}
                            aria-label="Next notifications"
                            onClick={() => setNotificationPage(currentNotifPage + 1)}
                          >
                            <ChevronRight size={16} />
                          </button>
                        </li>
                      )}
                    </>
                  )}
                </ul>
            </div>
          </div>

          <div className={`dropdown-anchor${workspaceNavigation ? " seller-mobile-menu" : ""}`}>
            <button type="button" className="icon-action" title="Menu" aria-label="Open menu"
              aria-expanded={openPanel === "menu"} onClick={(event) => togglePanel(event, "menu")}>
              <Menu size={16} />
            </button>
            <div className={`dropdown-panel animated ${openPanel === "menu" ? "open" : ""}`}
              onClick={(event) => event.stopPropagation()}>
              <div className="dropdown-head">Menu</div>
              <nav className="dropdown-menu" aria-label="Main menu">
                {APP_NAV_ITEMS.filter((item) => {
                  if (!hasAnyRole(item.roles)) return false;
                  const groupedBusinessPage = ["/inventory", "/orders", "/invoices", "/logistics"].includes(item.link);
                  return workspaceNavigation || !hasAnyRole(["wholesaler"]) || !groupedBusinessPage;
                }).map((item) => (
                  <Link key={item.name} to={item.link} onClick={() => setOpenPanel(null)}>{item.name}</Link>
                ))}
              </nav>
            </div>
          </div>

          <div className="dropdown-anchor">
            <button
              className="icon-action"
              title="Profile"
              aria-label="Profile"
              aria-expanded={openPanel === "profile"}
              onClick={(event) => togglePanel(event, "profile")}
            >
              <User size={16} />
            </button>
            <div
              className={`dropdown-panel animated ${openPanel === "profile" ? "open" : ""}`}
              onClick={(event) => event.stopPropagation()}
            >
                <div className="profile-head">
                  <span className="profile-avatar">{avatarLetter}</span>
                  <div>
                    <span className="profile-name">{displayName}</span>
                    <span className="profile-biz">{displayBusiness}</span>
                    <span className="profile-meta">{displayRole}</span>
                  </div>
                </div>
                <nav className="dropdown-menu">
                  {hasAnyRole(ROUTE_ACCESS["/businesses/new"]) && (
                    <Link to="/businesses/new" onClick={() => setOpenPanel(null)}>Add a business</Link>
                  )}
                  {hasAnyRole(ROUTE_ACCESS["/settings"]) && (
                    <Link className={workspaceNavigation ? "seller-profile-settings" : undefined} to="/settings" onClick={() => setOpenPanel(null)}>
                      <Settings size={15} /> Settings
                    </Link>
                  )}
                  <button
                    type="button"
                    className="danger"
                    onClick={() => requestLogoutConfirmation()}
                  >
                    <LogOut size={15} /> Logout
                  </button>
                </nav>
            </div>
          </div>
        </div>
      </header>
      <ConfirmDialog
        open={confirmLogout}
        title="Log out?"
        message="You will need to sign in again to access your account."
        confirmLabel="Log out"
        onConfirm={handleLogout}
        onCancel={cancelLogoutConfirmation}
      />
    </>
  );
}

export default Topbar;
