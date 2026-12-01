"use client";

import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

const C = { brand: "#4f46e5", wait: "#378add", grid: "#eceef2", axis: "#667085" };
const tip = { borderRadius: 12, border: "1px solid #e6e8ec", fontSize: 12, boxShadow: "none" } as const;

export type Daily = { label: string; inactivity: number; followup: number };

/** Reminder emails sent per day over the last 30 days, split by type. */
export function DailyChart({ data }: { data: Daily[] }) {
  return (
    <div className="h-64 px-2 pb-4 pt-2" role="img" aria-label="Reminder emails sent per day over the last 30 days">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ left: -18, right: 12, top: 8 }}>
          <CartesianGrid stroke={C.grid} vertical={false} />
          <XAxis dataKey="label" tick={{ fontSize: 11, fill: C.axis }} tickLine={false} axisLine={false} interval={4} />
          <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: C.axis }} tickLine={false} axisLine={false} />
          <Tooltip contentStyle={tip} cursor={{ fill: "#f3f4fb" }} />
          <Legend iconType="circle" wrapperStyle={{ fontSize: 12 }} />
          <Bar dataKey="inactivity" name="No-enquiry reminders" stackId="a" fill={C.brand} radius={[0, 0, 0, 0]} />
          <Bar dataKey="followup" name="Incomplete-enquiry follow-ups" stackId="a" fill={C.wait} radius={[4, 4, 0, 0]} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

/** Top people by reminder emails received. */
export function PeopleBars({ data }: { data: { name: string; inactivity: number; followup: number }[] }) {
  return (
    <div className="px-2 pb-4 pt-2" style={{ height: Math.max(160, data.length * 40 + 40) }} role="img" aria-label="Reminder emails received per person">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} layout="vertical" margin={{ left: 8, right: 16, top: 4 }}>
          <CartesianGrid stroke={C.grid} horizontal={false} />
          <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11, fill: C.axis }} tickLine={false} axisLine={false} />
          <YAxis type="category" dataKey="name" width={110} tick={{ fontSize: 12, fill: C.axis }} tickLine={false} axisLine={false} />
          <Tooltip contentStyle={tip} cursor={{ fill: "#f3f4fb" }} />
          <Bar dataKey="inactivity" name="No-enquiry reminders" stackId="a" fill={C.brand} />
          <Bar dataKey="followup" name="Incomplete-enquiry follow-ups" stackId="a" fill={C.wait} radius={[0, 4, 4, 0]} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
