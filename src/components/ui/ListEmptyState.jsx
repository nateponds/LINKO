export default function ListEmptyState({ message, children }) {
  return (
    <div className="page-empty">
      <p>{message}</p>
      {children}
    </div>
  );
}
