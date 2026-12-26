import { useState } from "react";
import { request, useApi, ApiError, type AlertEvent } from "../api";
import { useText } from "../text";

function Item({ event, done }: { event: AlertEvent; done: () => void }) {
  const { t, num, stamp, error, sep } = useText();
  const [note, write] = useState(""), [failed, fail] = useState(""), [busy, spin] = useState(false);
  const minutes = Math.floor(((event.ended ?? Date.now() / 1000) - event.started) / 60);
  return (
    <li className="event" data-open={event.ended == null} data-critical={!!event.critical}>
      <div className="eventHead">
        <h3>{t("type." + event.type)}</h3>
        <span className="tag">{t(event.ended == null ? "active" : "ended")}</span>
        {!!event.critical && <span className="tag danger">{t("critical")}</span>}
      </div>
      <p className="muted">
        {stamp(event.started)}{sep}{num(minutes, 0)} {t("minutes")}
        {event.worst != null && (event.type === "high" || event.type === "low") && `${sep}${t("worst")} ${num(event.worst, 2)}°`}
      </p>
      {event.ack_at ? (
        <p>{t("ackBy")}: <bdi>{event.ack_by}</bdi>{event.note && <>{sep}{event.note}</>}</p>
      ) : (
        <form className="ack" onSubmit={async (e) => {
          e.preventDefault();
          spin(true);
          try { await request("POST", "ack", {}, { id: event.id, note }); done(); }
          catch (x) { fail((x as ApiError).code); spin(false); }
        }}>
          <input aria-label={t("note")} placeholder={t("note")} value={note} maxLength={500} onChange={(e) => write(e.target.value)} />
          <button className="primary" disabled={busy}>{t("ack")}</button>
        </form>
      )}
      {failed && <p role="alert" className="problem">{error(failed)}</p>}
    </li>
  );
}

export default function Events() {
  const { t, error } = useText();
  const { data, error: failed, reload } = useApi<{ events: AlertEvent[] }>("events", {}, 30000);
  if (!data) return <p className="empty">{failed ? error(failed) : t("loading")}</p>;
  if (!data.events.length) return <p className="empty">{t("noEvents")}</p>;
  return <ul className="events">{data.events.map((e) => <Item key={e.id} event={e} done={reload} />)}</ul>;
}
