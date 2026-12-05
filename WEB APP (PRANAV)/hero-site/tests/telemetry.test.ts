import { describe, it } from "node:test";
import assert from "node:assert/strict";

import {
  TELEMETRY_DEFAULTS,
  computeShiftSummary,
  createTelemetryStore,
  escapeCsvField,
  formatComplianceCSV,
  formatComplianceJSON,
  type ComplianceEvent,
  type ComplianceExportPayload,
} from "../src/data/telemetryStore.ts";

const ISO_8601_UTC_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;

/**
 * Minimal RFC-4180 compliant CSV parser for round-trip verification of
 * quoted fields, escaped double-quotes (""), embedded commas, and CRLF/LF.
 */
function parseRfc4180Csv(csv: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;

  for (let i = 0; i < csv.length; i += 1) {
    const ch = csv[i];

    if (inQuotes) {
      if (ch === '"') {
        if (csv[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
      continue;
    }

    if (ch === '"' && field.length === 0) {
      inQuotes = true;
    } else if (ch === ",") {
      row.push(field);
      field = "";
    } else if (ch === "\r" && csv[i + 1] === "\n") {
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
      i += 1;
    } else if (ch === "\n") {
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else {
      field += ch;
    }
  }

  assert.equal(inQuotes, false, "CSV ended with an unclosed quoted field");
  row.push(field);
  rows.push(row);
  return rows;
}

describe("TelemetryStore & compliance exports", () => {
  it("1. Recording detection, false_alarm_rejected, human_confirm, blanket_deployed, and manual_estop accurately computes ShiftSummary", () => {
    const shiftStartedAt = "2026-11-28T08:00:00.000Z";
    const store = createTelemetryStore({
      storage: null,
      shiftId: "shift_test_01",
      shiftStartedAt,
    });

    const initial = store.getSummary();
    assert.deepEqual(initial, {
      totalDetections: 0,
      falseAlarmsRejected: 0,
      confirmedDeployments: 0,
      estopActivations: 0,
      avgInferenceMs: 0,
      humanConfirmations: 0,
      systemResets: 0,
      zoneChanges: 0,
      totalEvents: 0,
      shiftStartedAt,
      lastEventAt: null,
    });

    store.record({
      id: "evt_1",
      timestamp: "2026-11-28T08:05:00.000Z",
      type: "detection",
      zone: "Grill · Pan #2",
      confidence: 0.964,
      peakTempC: 312.5,
      inferenceMs: 18,
    });
    store.record({
      id: "evt_2",
      timestamp: "2026-11-28T08:06:00.000Z",
      type: "false_alarm_rejected",
      zone: "Sauté · Burner #1",
      confidence: 0.31,
      peakTempC: 118,
      inferenceMs: 16,
    });
    store.record({
      id: "evt_3",
      timestamp: "2026-11-28T08:07:30.000Z",
      type: "false_alarm_rejected",
      zone: "Fryer · Vat #1",
      confidence: 0.24,
      inferenceMs: 21,
    });
    store.record({
      id: "evt_4",
      timestamp: "2026-11-28T08:10:00.000Z",
      type: "detection",
      zone: "Grill · Pan #2",
      confidence: 0.978,
      peakTempC: 348.2,
      inferenceMs: 19,
    });
    store.record({
      id: "evt_5",
      timestamp: "2026-11-28T08:10:08.000Z",
      type: "human_confirm",
      zone: "Grill · Pan #2",
      operator: "Chef Rivera",
    });
    store.record({
      id: "evt_6",
      timestamp: "2026-11-28T08:10:12.000Z",
      type: "blanket_deployed",
      zone: "Grill · Pan #2",
      operator: "Chef Rivera",
      metadata: { blanketSize: "14x14", standoffCm: 42 },
    });
    store.record({
      id: "evt_7",
      timestamp: "2026-11-28T08:15:45.000Z",
      type: "manual_estop",
      zone: "Grill · Pan #2",
      operator: "Safety Lead",
    });

    const summary = store.getSummary();
    // Average of [18, 16, 21, 19] = 74 / 4 = 18.5 ms (events without inferenceMs are excluded)
    assert.deepEqual(summary, {
      totalDetections: 2,
      falseAlarmsRejected: 2,
      confirmedDeployments: 1,
      estopActivations: 1,
      avgInferenceMs: 18.5,
      humanConfirmations: 1,
      systemResets: 0,
      zoneChanges: 0,
      totalEvents: 7,
      shiftStartedAt,
      lastEventAt: "2026-11-28T08:15:45.000Z",
    });

    assert.deepEqual(
      computeShiftSummary(store.getEvents(), shiftStartedAt),
      summary,
    );
  });

  it("2. formatComplianceCSV properly escapes commas, double quotes, and line breaks per RFC-4180", () => {
    const expectedHeader =
      "id,timestamp,type,zone,detail,confidence,peakTempC,inferenceMs,operator,metadata";
    assert.equal(formatComplianceCSV([]), expectedHeader);

    assert.equal(escapeCsvField("plain_value"), "plain_value");
    assert.equal(escapeCsvField("a,b"), '"a,b"');
    assert.equal(escapeCsvField('say "hello"'), '"say ""hello"""');
    assert.equal(escapeCsvField('zone "A", pan #2'), '"zone ""A"", pan #2"');
    assert.equal(escapeCsvField("line1\nline2"), '"line1\nline2"');
    assert.equal(escapeCsvField(undefined), "");
    assert.equal(escapeCsvField(null), "");

    const events: ComplianceEvent[] = [
      {
        id: "evt_csv_1",
        timestamp: "2026-11-28T09:00:00.000Z",
        type: "human_confirm",
        zone: "Grill, Pan #2",
        detail: 'Supervisor confirmed "Class K" grease flare-up, deploy now',
        confidence: 0.964,
        peakTempC: 325,
        inferenceMs: 18,
        operator: 'Rivera, "Chef" M.',
        metadata: {
          note: 'Checked "standoff", cleared line',
          standoffCm: 42,
        },
      },
      {
        id: "evt_csv_2",
        timestamp: "2026-11-28T09:01:00.000Z",
        type: "manual_estop",
        zone: "Fryer Station",
        detail: "Line 1 halt\nLine 2 \"verified\"",
      },
    ];

    const csv = formatComplianceCSV(events);

    // Rows must use RFC-4180 CRLF delimiters
    assert.ok(csv.includes("\r\n"), "Expected CRLF row separators");
    assert.ok(csv.startsWith(`${expectedHeader}\r\n`));

    // Verify exact RFC-4180 quoting in raw output
    assert.ok(csv.includes('"Grill, Pan #2"'));
    assert.ok(
      csv.includes(
        '"Supervisor confirmed ""Class K"" grease flare-up, deploy now"',
      ),
    );
    assert.ok(csv.includes('"Rivera, ""Chef"" M."'));

    // Round-trip parse must recover exact cell values across all 10 columns
    const parsedRows = parseRfc4180Csv(csv);
    assert.equal(parsedRows.length, 3);
    assert.deepEqual(parsedRows[0], expectedHeader.split(","));

    assert.deepEqual(parsedRows[1], [
      "evt_csv_1",
      "2026-11-28T09:00:00.000Z",
      "human_confirm",
      "Grill, Pan #2",
      'Supervisor confirmed "Class K" grease flare-up, deploy now',
      "0.964",
      "325",
      "18",
      'Rivera, "Chef" M.',
      JSON.stringify(events[0].metadata),
    ]);

    assert.deepEqual(parsedRows[2], [
      "evt_csv_2",
      "2026-11-28T09:01:00.000Z",
      "manual_estop",
      "Fryer Station",
      'Line 1 halt\nLine 2 "verified"',
      "",
      "",
      "",
      "",
      "",
    ]);
  });

  it("3. formatComplianceJSON produces valid parseable JSON with a timestamped shift summary", () => {
    const shiftStartedAt = "2026-11-28T10:00:00.000Z";
    const store = createTelemetryStore({
      storage: null,
      shiftId: "shift_json_01",
      shiftStartedAt,
    });

    store.record({
      id: "evt_json_1",
      timestamp: "2026-11-28T10:02:00.000Z",
      type: "detection",
      zone: "Grill · Pan #2",
      confidence: 0.964,
      peakTempC: 318.4,
      inferenceMs: 17.6,
    });
    store.record({
      id: "evt_json_2",
      timestamp: "2026-11-28T10:02:05.000Z",
      type: "human_confirm",
      zone: "Grill · Pan #2",
      operator: "Chef Alex",
    });
    store.record({
      id: "evt_json_3",
      timestamp: "2026-11-28T10:02:09.000Z",
      type: "blanket_deployed",
      zone: "Grill · Pan #2",
      operator: "Chef Alex",
      metadata: { smothered: true },
    });

    const events = store.getEvents();
    const summary = store.getSummary();

    const jsonFromFormatter = formatComplianceJSON(events, summary);
    const jsonFromStore = store.exportJSON();

    for (const rawJson of [jsonFromFormatter, jsonFromStore]) {
      let parsed: ComplianceExportPayload;
      assert.doesNotThrow(() => {
        parsed = JSON.parse(rawJson) as ComplianceExportPayload;
      });
      parsed = JSON.parse(rawJson) as ComplianceExportPayload;

      assert.equal(parsed.schemaVersion, "1.0");
      assert.match(parsed.exportedAt, ISO_8601_UTC_RE);
      assert.ok(!Number.isNaN(Date.parse(parsed.exportedAt)));

      assert.equal(parsed.summary.shiftStartedAt, shiftStartedAt);
      assert.match(parsed.summary.shiftStartedAt, ISO_8601_UTC_RE);
      assert.equal(parsed.summary.lastEventAt, "2026-11-28T10:02:09.000Z");
      assert.match(parsed.summary.lastEventAt!, ISO_8601_UTC_RE);
      assert.equal(parsed.summary.totalDetections, 1);
      assert.equal(parsed.summary.humanConfirmations, 1);
      assert.equal(parsed.summary.confirmedDeployments, 1);
      assert.equal(parsed.summary.falseAlarmsRejected, 0);
      assert.equal(parsed.summary.estopActivations, 0);
      assert.equal(parsed.summary.avgInferenceMs, 17.6);
      assert.equal(parsed.summary.totalEvents, 3);

      assert.equal(parsed.events.length, 3);
      assert.deepEqual(parsed.events, events);
    }
  });

  it("4. Autonomous AEGIS-DRAG deployment strictly above 20% confidence (0 arm motors, without human_confirm) and instant manual_estop compute ShiftSummary accurately", () => {
    assert.equal(TELEMETRY_DEFAULTS.autoDeployThresholdPct, 20);
    assert.equal(TELEMETRY_DEFAULTS.autoDeployArmAngleDeg, 0);

    const shiftStartedAt = "2026-11-29T16:00:00.000Z";
    const store = createTelemetryStore({
      storage: null,
      shiftId: "shift_auto_01",
      shiftStartedAt,
    });

    // Strict >20% boundary: 20.0% must not trigger autonomous deploy
    const atBoundary = store.recordAutonomousDeployment({
      zone: "Grill · Pan #1",
      confidence: 20,
    });
    assert.equal(atBoundary.triggered, false);
    assert.equal(atBoundary.reason, "below_threshold");

    const triggered = store.recordAutonomousDeployment({
      zone: "Grill · Pan #1",
      confidence: 0.88,
      peakTempC: 342,
      inferenceMs: 18,
      recordDetection: true,
      detectionTimestamp: "2026-11-29T16:01:00.000Z",
      timestamp: "2026-11-29T16:01:02.000Z",
    });
    assert.equal(triggered.triggered, true);
    assert.equal(triggered.deploymentEvent?.metadata?.thresholdPct, 20);
    assert.equal(triggered.deploymentEvent?.metadata?.armAngleDeg, 0);

    store.record({
      id: "evt_auto_3",
      timestamp: "2026-11-29T16:01:05.000Z",
      type: "manual_estop",
      zone: "Grill · Pan #1",
      detail: "Instant E-stop override engaged",
    });

    const summary = store.getSummary();
    assert.deepEqual(summary, {
      totalDetections: 1,
      falseAlarmsRejected: 0,
      confirmedDeployments: 1,
      estopActivations: 1,
      avgInferenceMs: 18,
      humanConfirmations: 0,
      systemResets: 0,
      zoneChanges: 0,
      totalEvents: 3,
      shiftStartedAt,
      lastEventAt: "2026-11-29T16:01:05.000Z",
    });

    const parsedJson = JSON.parse(store.exportJSON()) as ComplianceExportPayload;
    assert.equal(parsedJson.summary.confirmedDeployments, 1);
    assert.equal(parsedJson.summary.humanConfirmations, 0);
    assert.equal(parsedJson.summary.estopActivations, 1);
    assert.equal(parsedJson.events.length, 3);
    assert.match(parsedJson.system.suppression, /aegis-?drag/i);
    assert.match(parsedJson.system.safetyModel, />20%/i);

    const parsedCsv = parseRfc4180Csv(store.exportCSV());
    assert.equal(parsedCsv.length, 4);
    assert.equal(parsedCsv[2][2], "blanket_deployed");
    assert.equal(parsedCsv[3][2], "manual_estop");
  });
});
