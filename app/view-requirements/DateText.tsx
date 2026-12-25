const format = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
  // Fixed so the server and browser render the same text.
  timeZone: "Asia/Kolkata",
});

export default function DateText({ value }: { value: string }) {
  return <time dateTime={value}>{format.format(new Date(value))}</time>;
}
