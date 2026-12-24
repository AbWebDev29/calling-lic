import { format } from "date-fns";

export default function SafeDate({ date, className }: { date: string | number | Date, className?: string }) {
  return <span className={className}>{format(new Date(date), "dd MMM yyyy, HH:mm")}</span>;
}
