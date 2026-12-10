"use client";

/** Prints the page; the sidebar and everything but the sheet are left off the paper. */
export function PrintButton({ className = "" }: { className?: string }) {
  return (
    <button type="button" onClick={() => window.print()} className={`btn-outline print:hidden ${className}`}>
      Print the sheet
    </button>
  );
}
