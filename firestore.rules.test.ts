import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const rulesPath = path.resolve('firestore.rules');
const blueprintPath = path.resolve('firebase-blueprint.json');
const rules = fs.readFileSync(rulesPath, 'utf8');
const blueprint = JSON.parse(fs.readFileSync(blueprintPath, 'utf8')) as {
  entities: Record<string, { properties: Record<string, { maxLength?: number; pattern?: string; enum?: string[] }>; required: string[] }>;
  firestore: Record<string, { schema: { $ref: string } }>;
};

test('firestore.rules enforces default-deny, all blueprint collections, and Dirty Dozen invariants', () => {
  assert.match(rules, /rules_version\s*=\s*'2';/);
  assert.match(rules, /match \/\{document=\*\*\}\s*\{\s*allow read, write: if false;\s*\}/);

  // Every collection in firebase-blueprint.json must have a match block
  for (const collectionPath of Object.keys(blueprint.firestore)) {
    assert.ok(
      rules.includes(`match ${collectionPath}`),
      `Missing match block for blueprint path ${collectionPath}`,
    );
  }

  // Dirty Dozen Guard Checks:
  // 1 & 2 & 3: Anti-inflation / anti-reset on clickCounters
  assert.match(rules, /incoming\(\)\.clickCount\s*==\s*1/);
  assert.match(rules, /incoming\(\)\.clickCount\s*==\s*existing\(\)\.clickCount\s*\+\s*1/);

  // 4 & 5: Strict keys & immutable metadata during visitor increment
  assert.match(rules, /affectedKeys\(\)\.hasOnly\(\['clickCount', 'lastClickedAt'\]\)/);
  assert.match(rules, /data\.keys\(\)\.hasAll\(/);
  assert.match(rules, /data\.keys\(\)\.hasOnly\(/);

  // 6: Strict server timestamp checks (no spoofed client timestamps)
  assert.match(rules, /incoming\(\)\.createdAt\s*==\s*request\.time/);
  assert.match(rules, /incoming\(\)\.lastClickedAt\s*==\s*request\.time/);
  assert.match(rules, /incoming\(\)\.clickedAt\s*==\s*request\.time/);

  // 7: Path ID hardening synchronized with blueprint regex
  const idPattern = blueprint.entities.ClickCounter.properties.elementId.pattern;
  assert.ok(idPattern, 'Blueprint elementId must specify regex pattern');
  assert.match(rules, /function isValidId\(id\)/);
  assert.match(rules, /id\.size\(\)\s*<=\s*128/);

  // 8 & 9: Enum and string maxLength boundaries synchronized with blueprint
  const labelMax = blueprint.entities.ClickCounter.properties.label.maxLength;
  assert.equal(labelMax, 120);
  assert.match(rules, /data\.label\.size\(\)\s*<=\s*120/);
  const routeMax = blueprint.entities.ClickCounter.properties.route.maxLength;
  assert.equal(routeMax, 40);
  assert.match(rules, /val\.size\(\)\s*<=\s*40/);

  // 10 & 11: Admin-only reads with email_verified == true (no email spoofing)
  assert.match(rules, /request\.auth\.token\.email_verified\s*==\s*true/);
  assert.match(rules, /allow list:\s*if isAdmin\(\);/);

  // 12: ClickEvents are strictly immutable; admins cannot self-escalate
  assert.match(rules, /match \/clickEvents\/\{eventId\}[\s\S]*allow update:\s*if false;/);
  assert.match(rules, /match \/admins\/\{adminUid\}[\s\S]*allow create:[\s\S]*isAdmin\(\)/);

  // 13 & 14: Booking requests are write-only for visitors, bounded 1..3 slots, and private to admins
  assert.match(rules, /match \/bookingRequests\/\{requestId\}[\s\S]*allow get:\s*if isVerifiedUser\(\) && isValidId\(requestId\) && isAdmin\(\);/);
  assert.match(rules, /data\.status == 'pending'/);
  assert.match(rules, /data\.syncedToSheet == false/);
  assert.match(rules, /slots\.size\(\) <= 3/);
  assert.match(rules, /match \/studioSettings\/\{settingId\}[\s\S]*allow get:\s*if isVerifiedUser\(\) && isValidId\(settingId\) && isAdmin\(\);/);
});
