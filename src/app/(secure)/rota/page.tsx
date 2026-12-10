import { redirect } from "next/navigation";
import { connection } from "next/server";
import { mondayOnOrBefore } from "@/lib/rota/dates";

export const instant = false;

export default async function RotaIndex() {
  await connection();
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Europe/London",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const year = parts.find((part) => part.type === "year")?.value ?? "2026";
  const month = parts.find((part) => part.type === "month")?.value ?? "01";
  const day = parts.find((part) => part.type === "day")?.value ?? "01";
  redirect(`/rota/${mondayOnOrBefore(`${year}-${month}-${day}`)}`);
}
