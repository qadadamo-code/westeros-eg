/** /walkie — Planet CRM's walkie-talkie page, as it is (src/planet/components/ptt). */
import PttApp from "@planet/components/ptt/PttApp";
import { broadcastSync } from "@planet/lib/realtime";

export default function WalkiePage() {
  // 📡 تنبيهٌ بلا محتوى لبقيّة الأجهزة: يجلب كلٌّ ما يخصّه (عدّاد · رنين الطارئ)
  return (
    <div className="p-2 sm:p-4">
      <PttApp api="/api/ptt" title="ووكي توكي" onPosted={({ prio, ping }) => broadcastSync({ type: "ptt", prio, ...(ping ? { ping: true } : {}) })} />
    </div>
  );
}
