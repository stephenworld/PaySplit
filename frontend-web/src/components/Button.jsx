export default function Button({
  title,
  icon,
  style,
  type = "button",
  onClick,
}) {
  return (
    <button
      type={type}
      onClick={onClick}
      className={`inline-flex items-center gap-2 rounded-xl font-[Inter] whitespace-nowrap cursor-pointer text-white transition ${
        style ?? "bg-transparent px-4 py-2.5"
      }`}
    >
      <span>{title}</span>
      {icon}
    </button>
  );
}
