"use client";
import { Bell } from "lucide-react";
import { useEffect, useState } from "react";
import { api } from "./api";
type Notice = { id: number; message: string; seen: number };
export function Notices() {
  const [items, set] = useState<Notice[]>([]);
  const [open, toggle] = useState(false);
  useEffect(() => {
    const load = () =>
      api<Notice[]>("/api/notices")
        .then(set)
        .catch(() => {});
    void load();
    const timer = setInterval(load, 30000);
    return () => clearInterval(timer);
  }, []);
  const unread = items.filter((n) => !n.seen).length;
  return (
    <div className="relative">
      <button
        aria-label={`Notifications, ${unread} unread`}
        aria-expanded={open}
        onClick={() => {
          toggle(!open);
          if (!open && unread)
            void api("/api/notices", "PATCH", { id: items[0].id })
              .then(() => set(items.map((n) => ({ ...n, seen: 1 }))))
              .catch(() => {});
        }}
        className="relative grid size-9 place-items-center"
      >
        <Bell size={20} />
        {unread > 0 && <span className="absolute top-0 right-0 size-2 rounded-full bg-amber-400" />}
      </button>
      {open && (
        <div className="absolute right-0 z-50 mt-3 max-h-[60vh] w-72 max-w-[70vw] overflow-auto rounded-xl border bg-card p-4 text-sm shadow-xl">
          <strong>Notifications</strong>
          {!items.length && <p className="py-3">You’re all caught up.</p>}
          {items.map((n) => (
            <a key={n.id} href={n.message.startsWith("Low storage") ? "/admin" : "/requests"} className="block border-b py-3">
              {n.message}
            </a>
          ))}
        </div>
      )}
    </div>
  );
}
