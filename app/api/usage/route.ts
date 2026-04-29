import { NextResponse } from "next/server";
import { readAllEvents } from "@/lib/reader";
import { aggregate } from "@/lib/aggregate";

export async function GET() {
  const events = await readAllEvents();
  const stats = aggregate(events);
  return NextResponse.json(stats);
}
