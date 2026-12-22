export type MemberBackupRow = {
  role: string;
  priority: number;
  backup_name: string;
  backup_group: string;
  ready: boolean;
};

export type MemberBackupCard = {
  key: string;
  name: string;
  group: string;
  ready: boolean;
  functions: { role: string; priority: number }[];
};

export function groupMemberBackups(rows: readonly MemberBackupRow[]): MemberBackupCard[] {
  const identities = new Map<string, MemberBackupRow[]>();
  for (const row of rows) {
    // The existing RPC exposes no ID. Match exact display name, group and
    // activation state; never combine two rows of the same role at different
    // priorities, which can indicate different people with the same name.
    const identity = JSON.stringify([row.backup_name, row.backup_group, row.ready]);
    const entries = identities.get(identity);
    if (entries) entries.push(row);
    else identities.set(identity, [row]);
  }
  return [...identities].flatMap(([identity, entries]) => {
    const byRole = new Map<string, Set<number>>();
    for (const { role, priority } of entries) {
      const priorities = byRole.get(role) ?? new Set<number>();
      priorities.add(priority);
      byRole.set(role, priorities);
    }

    const { backup_name: name, backup_group: group, ready } = entries[0]!;
    if ([...byRole.values()].some(priorities => priorities.size > 1)) {
      return [...byRole].flatMap(([role, priorities]) => [...priorities].map(priority => ({
        key: JSON.stringify([identity, role, priority]), name, group, ready,
        functions: [{ role, priority }]
      })));
    }
    return [{
      key: identity, name, group, ready,
      functions: [...byRole].map(([role, priorities]) => ({ role, priority: [...priorities][0]! }))
    }];
  });
}
