import { describe, expect, it } from 'vitest';
import { computeFormAnalytics, computeNpsBreakdown } from '../analytics';
import { escapeCsvCell, generateResponsesCsv } from '../engine';
import { createStarterWorkspace } from '../starterData';
import { exportWorkspaceJson, parseWorkspaceImportJson } from '../storage';

describe('HeyForm analytics, NPS calculations, CSV export & workspace backup', () => {
  it('ships 3 realistic starter forms including Product Feedback NPS Survey with 8 responses', () => {
    const ws = createStarterWorkspace();
    expect(ws.forms).toHaveLength(3);

    const npsForm = ws.forms.find((f) => f.id === 'frm_nps_feedback');
    expect(npsForm).toBeDefined();
    expect(npsForm?.status).toBe('active');

    const npsResponses = ws.responses.filter((r) => r.formId === 'frm_nps_feedback');
    expect(npsResponses).toHaveLength(8);

    const analytics = computeFormAnalytics(npsForm!, ws.responses);
    expect(analytics.totalResponses).toBe(8);
    expect(analytics.completedResponses).toBe(7);
    expect(analytics.completionRate).toBe(88);
    // Starter NPS scores: 10, 9, 6, 8, 10, 5, 9, 8 => 4 promoters, 2 passives, 2 detractors => +25
    expect(analytics.primaryNps).toEqual({
      score: 25,
      promoters: 4,
      passives: 2,
      detractors: 2,
      total: 8,
    });
    expect(analytics.averageRating).toBe(4.1);

    // Check categorical bucket distribution for multiple_choice
    const areaInsight = analytics.fieldInsights.find(
      (ins) => ins.field.id === 'fld_nps_area',
    );
    expect(areaInsight?.kind).toBe('categorical');
    const builderBucket = areaInsight?.buckets.find(
      (b) => b.label === 'Visual Workflow Builder',
    );
    expect(builderBucket?.count).toBe(4);
    expect(builderBucket?.percentage).toBe(50);
  });

  it('computes NPS accurately across edge cases', () => {
    expect(computeNpsBreakdown([])).toBeNull();
    expect(computeNpsBreakdown([10, 9])).toEqual({
      score: 100,
      promoters: 2,
      passives: 0,
      detractors: 0,
      total: 2,
    });
    expect(computeNpsBreakdown([3, 6, 7, 10])).toEqual({
      score: -25,
      promoters: 1,
      passives: 1,
      detractors: 2,
      total: 4,
    });
  });

  it('escapes RFC-4180 CSV cells and exports form responses cleanly', () => {
    expect(escapeCsvCell('simple')).toBe('simple');
    expect(escapeCsvCell('hello, "world"')).toBe('"hello, ""world"""');
    expect(escapeCsvCell('line1\nline2')).toBe('"line1\nline2"');

    const ws = createStarterWorkspace();
    const npsForm = ws.forms[0];
    const npsResponses = ws.responses.filter((r) => r.formId === npsForm.id);
    const csv = generateResponsesCsv(npsForm, npsResponses);
    const lines = csv.split('\n');

    expect(lines).toHaveLength(9); // header + 8 responses
    expect(lines[0]).toContain('Response ID,Submitted At,Status,Duration (s)');
    expect(lines[0]).toContain('How likely are you to recommend');
    expect(csv).toContain('maya.chen@northstarlabs.io');
    expect(csv).toContain('Scheduled PDF executive digests; Automated theme synthesis on responses');
  });

  it('round-trips workspace JSON export/import and rejects malformed backups', () => {
    const ws = createStarterWorkspace();
    const exported = exportWorkspaceJson(ws);
    const restored = parseWorkspaceImportJson(exported);

    expect(restored.forms).toHaveLength(ws.forms.length);
    expect(restored.responses).toHaveLength(ws.responses.length);
    expect(restored.forms[0].title).toBe(ws.forms[0].title);

    expect(() => parseWorkspaceImportJson('not-json')).toThrow(/not valid JSON/i);
    expect(() => parseWorkspaceImportJson('{"hello":"world"}')).toThrow(
      /does not match/i,
    );
  });
});
