import { useRef } from "react";
import { formatMoneyInput } from "../utils/currency";

function countSignificantChars(str) {
  return (str.match(/[\d.]/g) || []).length;
}

function findCursorIndex(formatted, significantCount) {
  if (significantCount <= 0) return 0;
  let seen = 0;
  for (let i = 0; i < formatted.length; i += 1) {
    if (/[\d.]/.test(formatted[i])) {
      seen += 1;
      if (seen === significantCount) {
        return i + 1;
      }
    }
  }
  return formatted.length;
}

/**
 * Reusable currency input that displays thousand-separator commas while keeping
 * mobile numeric decimal keypads via inputMode="decimal".
 */
export default function CurrencyInput({
  id,
  name,
  value,
  onChange,
  onValueChange,
  prefix,
  placeholder,
  disabled = false,
  required = false,
  hasError = false,
  bare = false,
  className = "",
  wrapperClassName = "",
  inputClassName = "",
  ariaLabel,
  ...rest
}) {
  const inputRef = useRef(null);
  const displayValue =
    value === null || value === undefined || value === ""
      ? ""
      : formatMoneyInput(value);

  const handleChange = (event) => {
    const rawValue = event.target.value;
    const selectionStart = event.target.selectionStart ?? rawValue.length;
    const significantBeforeCursor = countSignificantChars(
      rawValue.slice(0, selectionStart),
    );
    const formatted = formatMoneyInput(rawValue);

    onValueChange?.(formatted);
    if (onChange) {
      onChange({
        ...event,
        target: {
          ...event.target,
          name: name ?? event.target.name,
          value: formatted,
        },
      });
    }

    const nextCursor = findCursorIndex(formatted, significantBeforeCursor);
    window.requestAnimationFrame(() => {
      const el = inputRef.current;
      if (el && document.activeElement === el) {
        el.setSelectionRange(nextCursor, nextCursor);
      }
    });
  };

  const borderClasses = hasError
    ? "border-red-300 focus:border-red-500 focus:ring-2 focus:ring-red-500/20 focus-within:border-red-500 focus-within:ring-2 focus-within:ring-red-500/20"
    : "border-gray-200 focus:border-[#33A7F5] focus:ring-2 focus:ring-[#33A7F5]/20 focus-within:border-[#33A7F5] focus-within:ring-2 focus-within:ring-[#33A7F5]/20";

  if (prefix || bare) {
    const resolvedWrapper =
      wrapperClassName ||
      (bare
        ? "flex w-full items-center px-3.5"
        : `flex w-full items-center rounded-xl border bg-white px-3.5 transition ${borderClasses} ${disabled ? "bg-gray-50" : ""} ${className}`);

    return (
      <div className={resolvedWrapper}>
        {prefix && (
          <span className="mr-1.5 select-none text-sm text-[#667085]">
            {prefix}
          </span>
        )}
        <input
          ref={inputRef}
          id={id}
          name={name}
          type="text"
          inputMode="decimal"
          autoComplete="off"
          disabled={disabled}
          required={required}
          placeholder={placeholder}
          aria-label={ariaLabel}
          value={displayValue}
          onChange={handleChange}
          className={
            inputClassName ||
            "w-full bg-transparent py-2.5 text-sm text-[#101828] placeholder:text-gray-400 outline-none disabled:cursor-not-allowed"
          }
          {...rest}
        />
      </div>
    );
  }

  return (
    <input
      ref={inputRef}
      id={id}
      name={name}
      type="text"
      inputMode="decimal"
      autoComplete="off"
      disabled={disabled}
      required={required}
      placeholder={placeholder}
      aria-label={ariaLabel}
      value={displayValue}
      onChange={handleChange}
      className={`w-full rounded-xl border bg-white px-3.5 py-2.5 text-sm text-[#101828] placeholder:text-gray-400 outline-none transition disabled:cursor-not-allowed disabled:bg-gray-50 ${borderClasses} ${className}`}
      {...rest}
    />
  );
}
