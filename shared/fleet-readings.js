/** GENERATED from the existing Fleet date/time rules; no DOM or source transport. */
const TaxiQaidFleetReadings=(()=>{const normalizePlate=(typeof TaxiQaidSheetsModel!=='undefined'?TaxiQaidSheetsModel:require('./sheets-model.js')).plate;
    function isFleetInspectionDate(date) {
      const value = new Date(`${date}T00:00:00Z`);
      return /^\d{4}-\d{2}-\d{2}$/.test(date) && Number.isFinite(value.getTime()) &&
        value.toISOString().slice(0, 10) === date;
    }

    function normalizeFleetInspectionDateTime(dateValue, timeValue) {
      // Sheets may return formatted cells or serialized Date objects. Convert
      // zoned timestamps explicitly to Riyadh, never the browser's timezone.
      function ksaParts(value) {
        if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/i.test(value) ||
            !isFleetInspectionDate(value.slice(0, 10))) return null;
        const timestamp = new Date(value);
        if (!Number.isFinite(timestamp.getTime())) return null;
        return Object.fromEntries(new Intl.DateTimeFormat("en-CA", {
          timeZone: "Asia/Riyadh", year: "numeric", month: "2-digit", day: "2-digit",
          hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23"
        }).formatToParts(timestamp).map(part => [part.type, part.value]));
      }

      let date = String(dateValue ?? "").trim();
      let time = String(timeValue ?? "").trim();
      if (date.includes("T")) {
        const parts = ksaParts(date);
        if (!parts) return null;
        date = `${parts.year}-${parts.month}-${parts.day}`;
      } else {
        // Match the day/month/year convention used by Trip Check's legacy records.
        const legacy = date.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
        if (legacy) date = `${legacy[3]}-${legacy[2].padStart(2, "0")}-${legacy[1].padStart(2, "0")}`;
      }
      if (time.includes("T")) {
        const parts = ksaParts(time);
        if (!parts) return null;
        time = `${parts.hour}:${parts.minute}:${parts.second}`;
      }
      const clock = time.match(/^(\d{1,2}):([0-5]\d)(?::([0-5]\d))?\s*(AM|PM)?$/i);
      if (!isFleetInspectionDate(date) || !clock) return null;
      let hour = Number(clock[1]);
      if (clock[4]) {
        if (hour < 1 || hour > 12) return null;
        hour = hour % 12 + (clock[4].toUpperCase() === "PM" ? 12 : 0);
      } else if (hour > 23) return null;
      time = `${String(hour).padStart(2, "0")}:${clock[2]}:${clock[3] || "00"}`;
      return { date, time, sortKey: `${date}T${time}` };
    }

    function buildLatestPostTripReadings(records) {
      const latest = new Map();
      for (const record of records) {
        const plate = normalizePlate(record["Car Plate"] ?? record["car plate"]);
        const inspection = normalizeFleetInspectionDateTime(
          record["Date"] ?? record["date"], record["Time"] ?? record["time"]);
        const kmRaw = record["Odometer (KM)"] ?? record["odometer (km)"];
        const km = Number(kmRaw);
        if (!plate || !inspection || !["number", "string"].includes(typeof kmRaw) ||
            String(kmRaw).trim() === "" || !Number.isFinite(km) || km < 0) continue;

        // Date and time are stored as KSA local values by the Trip Check server.
        // A corrected older inspection must not supersede a newer inspection.
        const previous = latest.get(plate);
        if (!previous || inspection.sortKey >= previous.sortKey) {
          latest.set(plate, { km, ...inspection });
        }
      }
      return latest;
    }

return Object.freeze({normalizeDateTime:normalizeFleetInspectionDateTime,latest:buildLatestPostTripReadings});})();
if(typeof module!=='undefined'&&module.exports)module.exports=TaxiQaidFleetReadings;
