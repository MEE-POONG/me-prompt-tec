"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { ArrowRight, Boxes, Code2, Database, ExternalLink, Globe2, Layers3, Network as NetworkIcon } from "lucide-react";
import { labels } from "../lib/i18n.mjs";
import { networkColumns } from "../lib/network-layout.mjs";
import { Reveal } from "./motion.jsx";

const icons = [Globe2, Layers3, Code2, Database, Boxes, NetworkIcon];

function measureWires(stage, edges) {
  const bounds = stage.getBoundingClientRect();
  const vertical = getComputedStyle(stage).getPropertyValue("--network-direction").trim() === "vertical";
  const points = new Map(Array.from(stage.querySelectorAll("[data-network-node]"), (element) => {
    const rect = element.getBoundingClientRect();
    return [element.dataset.networkNode, {
      left: rect.left - bounds.left, right: rect.right - bounds.left,
      middle: rect.top + rect.height / 2 - bounds.top,
    }];
  }));
  const paths = edges.flatMap(({ source_id, target_id }) => {
    const source = points.get(source_id);
    const target = points.get(target_id);
    if (!source || !target) return [];
    if (vertical) {
      const x = Math.max(source.right, target.right) + 14;
      return [{ source_id, target_id, path: `M ${source.right} ${source.middle} C ${x} ${source.middle}, ${x} ${source.middle}, ${x} ${source.middle + 11}
        V ${target.middle - 11} Q ${x} ${target.middle}, ${target.right + 3} ${target.middle}` }];
    }
    const from = source.right + 1;
    const to = target.left - 4;
    const bend = (from + to) / 2;
    return [{ source_id, target_id, path: `M ${from} ${source.middle} C ${bend} ${source.middle}, ${bend} ${target.middle}, ${to} ${target.middle}` }];
  });
  return { width: bounds.width, height: bounds.height, vertical, paths };
}

function useNetworkWires(stage, edges, showWires) {
  const [geometry, setGeometry] = useState(null);
  useEffect(() => {
    const element = stage.current;
    if (!showWires || !element) return;
    let frame;
    const resize = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => setGeometry(measureWires(element, edges)));
    };
    const observer = new ResizeObserver(resize);
    observer.observe(element);
    element.querySelectorAll("[data-network-node]").forEach((node) => observer.observe(node));
    resize();
    return () => { cancelAnimationFrame(frame); observer.disconnect(); };
  }, [stage, edges, showWires]);
  return geometry;
}

function NodeDetails({ node, byId, edges, t }) {
  const related = [...edges.filter(({ target_id }) => target_id === node.id),
    ...edges.filter(({ source_id }) => source_id === node.id)];
  return <div className="network-details" id="network-node-details" aria-live="polite">
    <div className="network-description">
      <h3>{node.name}</h3>
      {node.description && <p>{node.description}</p>}
      {node.website_url && <a className="text-link" href={node.website_url}>{t.visitSystem}<ExternalLink size={15} aria-hidden /></a>}
    </div>
    {related.length > 0 && <ul className="network-connections" aria-label={t.networkLinks}>
      {related.map(({ source_id, target_id, label }) => <li key={`${source_id}-${target_id}`}>
        <span>{byId.get(source_id).name}</span><ArrowRight size={13} aria-hidden /><span>{byId.get(target_id).name}</span>
        {label && <small>{label}</small>}
      </li>)}
    </ul>}
  </div>;
}

export function NetworkDiagram({ nodes, edges, locale }) {
  const t = labels[locale];
  const columns = useMemo(() => networkColumns(nodes, edges), [nodes, edges]);
  const byId = new Map(nodes.map((node, index) => [node.id, { ...node, Icon: icons[index % icons.length] }]));
  const hub = columns.length > 2 && columns[1].length === 1 ? columns[1][0].id : nodes[0].id;
  const [choice, setChoice] = useState(null);
  const chosen = byId.get(choice) || byId.get(hub);
  const stage = useRef(null);
  const geometry = useNetworkWires(stage, edges, columns.length > 1);
  const marker = useId();
  const gradient = useId();

  return <Reveal className="network-panel">
    <div className="network-panel-inner" data-enter>
      <div className={columns.length > 1 ? "network-stage" : "network-stage network-compact"} ref={stage}
        style={{ "--network-columns": columns.length }}>
        {columns.length > 1 && geometry && <svg className="network-wires" viewBox={`0 0 ${geometry.width} ${geometry.height}`} aria-hidden="true">
          <defs>
            <linearGradient id={gradient} gradientUnits="userSpaceOnUse"
              x2={geometry.vertical ? 0 : geometry.width} y2={geometry.vertical ? geometry.height : 0}>
              <stop stopColor="var(--diagram-cyan)" /><stop offset=".55" stopColor="var(--diagram-violet)" />
              <stop offset="1" stopColor="var(--diagram-orange)" />
            </linearGradient>
            <marker id={marker} markerWidth="6" markerHeight="6" refX="5" refY="3" orient="auto" viewBox="0 0 6 6">
              <path d="M 0 0 L 6 3 L 0 6 Z" fill="var(--diagram-violet)" />
            </marker>
          </defs>
          {geometry.paths.map(({ source_id, target_id, path }) => <path key={`${source_id}-${target_id}`}
            className={source_id === chosen.id || target_id === chosen.id ? "is-active" : undefined}
            d={path} stroke={`url(#${gradient})`} markerEnd={`url(#${marker})`} />)}
        </svg>}
        {columns.map((nodesInColumn, column) => <div className="network-column" key={column} data-column={column % 3}>
          {nodesInColumn.map(({ id, name }) => {
            const { Icon } = byId.get(id);
            return <button type="button" key={id} className="network-point interactive-card" data-network-node={id}
              aria-controls="network-node-details" aria-pressed={chosen.id === id} onClick={() => setChoice(id)}>
              <span className="network-point-icon"><Icon size={23} strokeWidth={1.7} aria-hidden /></span>
              <span>{name}</span>
            </button>;
          })}
        </div>)}
      </div>
      <NodeDetails node={chosen} byId={byId} edges={edges} t={t} />
    </div>
  </Reveal>;
}
