import { useState } from "react";
import type { DeviceInfo } from "./api";
import { useText } from "./text";

/** Above this many devices a plain list is too long to scroll through. */
const SEARCH_FROM = 12;

export const matches = (d: DeviceInfo, query: string) => {
  const q = query.trim().toLocaleLowerCase("fa");
  return !q || d.id.includes(q) || d.name.toLocaleLowerCase("fa").includes(q);
};

export function DevicePicker({ devices, value, pick, floating }: {
  devices: DeviceInfo[]; value: string; pick: (id: string) => void; floating?: boolean;
}) {
  const { t, lang } = useText();
  const [query, search] = useState("");
  const long = devices.length > SEARCH_FROM;
  // The current device stays listed, so the box never shows a different one than the page.
  const shown = long ? devices.filter((d) => d.id === value || matches(d, query)) : devices;
  return (
    <span className={"devicePicker" + (floating ? " floating" : "")}>
      {long && (
        <input type="search" value={query} placeholder={lang === "fa" ? "جست‌وجوی دستگاه" : "Find a device"}
          aria-label={lang === "fa" ? "جست‌وجوی دستگاه" : "Find a device"}
          onChange={(e) => search(e.target.value)}
          onKeyDown={(e) => {
            if (e.key !== "Enter") return;
            const first = devices.find((d) => matches(d, query));
            if (first) { pick(first.id); search(""); }
          }} />
      )}
      <select className="devicePick" aria-label={t("devices")} value={value} onChange={(e) => { pick(e.target.value); search(""); }}>
        {shown.map((d) => <option key={d.id} value={d.id}>{long ? d.name + " · " + d.id : d.name}</option>)}
      </select>
    </span>
  );
}
