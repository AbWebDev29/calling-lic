export const formatPhone = (phone: string | null | undefined) =>
  (phone ?? "").replace(/^(\+\d{2})?(\d{5})(\d{5})$/, (_, code, a, b) => `${code ? `${code} ` : ""}${a} ${b}`);

const dateTime = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
const fileDate = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", year: "2-digit" });

export const formatDateTime = (value: string) => dateTime.format(new Date(value));
export const formatFileDate = (value: string) => fileDate.format(new Date(value));
export const formatCount = (value: number) => value.toLocaleString("en-IN");
