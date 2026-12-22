import React from "react";
import { cn } from "@/lib/utils/cn";

export function Table({ className, children, ...props }: React.TableHTMLAttributes<HTMLTableElement>) {
  return (
    <div className="w-full overflow-x-auto border border-[#e8dfd1] rounded-xl">
      <table className={cn("w-full text-left text-xs border-collapse", className)} {...props}>
        {children}
      </table>
    </div>
  );
}

export function TableHeader({ className, children, ...props }: React.HTMLAttributes<HTMLTableSectionElement>) {
  return (
    <thead className={cn("bg-[#FBF7EF] border-b border-[#e8dfd1] text-[#574f55] uppercase font-semibold tracking-wider", className)} {...props}>
      {children}
    </thead>
  );
}

export function TableBody({ className, children, ...props }: React.HTMLAttributes<HTMLTableSectionElement>) {
  return (
    <tbody className={cn("divide-y divide-[#f0e9dd] bg-white", className)} {...props}>
      {children}
    </tbody>
  );
}

export function TableRow({ className, children, ...props }: React.HTMLAttributes<HTMLTableRowElement>) {
  return (
    <tr className={cn("hover:bg-[#FBF7EF]/60 transition-colors", className)} {...props}>
      {children}
    </tr>
  );
}

export function TableHead({ className, children, ...props }: React.ThHTMLAttributes<HTMLTableCellElement>) {
  return (
    <th className={cn("px-4 py-3 font-semibold text-slate-700 whitespace-nowrap", className)} {...props}>
      {children}
    </th>
  );
}

export function TableCell({ className, children, ...props }: React.TdHTMLAttributes<HTMLTableCellElement>) {
  return (
    <td className={cn("px-4 py-3 text-slate-800 align-middle", className)} {...props}>
      {children}
    </td>
  );
}

export function TableEmptyState({ message = "No records found", colSpan = 6 }: { message?: string; colSpan?: number }) {
  return (
    <tr>
      <td colSpan={colSpan} className="text-center py-12 text-slate-400">
        <p className="text-sm font-medium">{message}</p>
        <p className="text-xs text-slate-400 mt-1">Try adjusting search criteria or filters</p>
      </td>
    </tr>
  );
}
