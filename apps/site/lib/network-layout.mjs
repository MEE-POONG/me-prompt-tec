export function networkColumns(nodes, edges) {
  const compact = () => [nodes];
  if (!edges.length || nodes.length > 10) return compact();

  const routes = new Map(nodes.map(({ id }) => [id, { next: [], pending: 0, depth: 0 }]));
  for (const { source_id, target_id } of edges) {
    routes.get(source_id).next.push(target_id);
    routes.get(target_id).pending += 1;
  }
  const queue = nodes.filter(({ id }) => routes.get(id).pending === 0).map(({ id }) => id);
  for (let cursor = 0; cursor < queue.length; cursor += 1) {
    const current = routes.get(queue[cursor]);
    for (const id of current.next) {
      const target = routes.get(id);
      target.depth = Math.max(target.depth, current.depth + 1);
      target.pending -= 1;
      if (target.pending === 0) queue.push(id);
    }
  }
  if (queue.length !== nodes.length) return compact();

  const columns = [];
  for (const node of nodes) (columns[routes.get(node.id).depth] ??= []).push(node);
  if (columns.length > 4 || columns.some((column) => column.length > 4)) return compact();
  return columns;
}
