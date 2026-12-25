import React from 'react';
import type { AnalogCircuitParams } from '../types/signal';
import { formatFarad, formatHenry, formatOhm } from '../utils/format';

interface CircuitSchematicProps {
  params: AnalogCircuitParams;
}

const Ground: React.FC<{ x: number; y: number }> = ({ x, y }) => (
  <g stroke="#64748B" strokeWidth="1.4" strokeLinecap="round">
    <line x1={x} y1={y} x2={x} y2={y + 8} />
    <line x1={x - 9} y1={y + 8} x2={x + 9} y2={y + 8} />
    <line x1={x - 5.5} y1={y + 12} x2={x + 5.5} y2={y + 12} />
    <line x1={x - 2.5} y1={y + 16} x2={x + 2.5} y2={y + 16} />
  </g>
);

const HResistor: React.FC<{ x: number; y: number; label: string; value: string }> = ({
  x,
  y,
  label,
  value,
}) => (
  <g>
    <rect
      x={x}
      y={y - 6}
      width={34}
      height={12}
      rx={2}
      fill="#131A27"
      stroke="#22D3EE"
      strokeWidth="1.5"
    />
    <text x={x + 17} y={y - 10} textAnchor="middle" fill="#CBD5E1" fontSize="9" fontFamily="monospace">
      {label}
    </text>
    <text x={x + 17} y={y + 17} textAnchor="middle" fill="#38BDF8" fontSize="8.5" fontFamily="monospace">
      {value}
    </text>
  </g>
);

const VResistor: React.FC<{ x: number; y: number; label: string; value: string }> = ({
  x,
  y,
  label,
  value,
}) => (
  <g>
    <rect
      x={x - 6}
      y={y}
      width={12}
      height={28}
      rx={2}
      fill="#131A27"
      stroke="#22D3EE"
      strokeWidth="1.5"
    />
    <text x={x + 11} y={y + 11} fill="#CBD5E1" fontSize="9" fontFamily="monospace">
      {label}
    </text>
    <text x={x + 11} y={y + 22} fill="#38BDF8" fontSize="8.5" fontFamily="monospace">
      {value}
    </text>
  </g>
);

const HCapacitor: React.FC<{ x: number; y: number; label: string; value: string }> = ({
  x,
  y,
  label,
  value,
}) => (
  <g>
    <line x1={x} y1={y - 9} x2={x} y2={y + 9} stroke="#F59E0B" strokeWidth="2" />
    <line x1={x + 7} y1={y - 9} x2={x + 7} y2={y + 9} stroke="#F59E0B" strokeWidth="2" />
    <text x={x + 3.5} y={y - 12} textAnchor="middle" fill="#CBD5E1" fontSize="9" fontFamily="monospace">
      {label}
    </text>
    <text x={x + 3.5} y={y + 19} textAnchor="middle" fill="#FBBF24" fontSize="8.5" fontFamily="monospace">
      {value}
    </text>
  </g>
);

const VCapacitor: React.FC<{ x: number; y: number; label: string; value: string }> = ({
  x,
  y,
  label,
  value,
}) => (
  <g>
    <line x1={x - 9} y1={y} x2={x + 9} y2={y} stroke="#F59E0B" strokeWidth="2" />
    <line x1={x - 9} y1={y + 7} x2={x + 9} y2={y + 7} stroke="#F59E0B" strokeWidth="2" />
    <text x={x + 13} y={y + 1} fill="#CBD5E1" fontSize="9" fontFamily="monospace">
      {label}
    </text>
    <text x={x + 13} y={y + 12} fill="#FBBF24" fontSize="8.5" fontFamily="monospace">
      {value}
    </text>
  </g>
);

const HInductor: React.FC<{ x: number; y: number; label: string; value: string }> = ({
  x,
  y,
  label,
  value,
}) => (
  <g>
    <path
      d={`M ${x} ${y} a 4.5 5 0 0 1 9 0 a 4.5 5 0 0 1 9 0 a 4.5 5 0 0 1 9 0 a 4.5 5 0 0 1 9 0`}
      fill="none"
      stroke="#34D399"
      strokeWidth="1.7"
    />
    <text x={x + 18} y={y - 9} textAnchor="middle" fill="#CBD5E1" fontSize="9" fontFamily="monospace">
      {label}
    </text>
    <text x={x + 18} y={y + 15} textAnchor="middle" fill="#34D399" fontSize="8.5" fontFamily="monospace">
      {value}
    </text>
  </g>
);

const VInductor: React.FC<{ x: number; y: number; label: string; value: string }> = ({
  x,
  y,
  label,
  value,
}) => (
  <g>
    <path
      d={`M ${x} ${y} a 5 4 0 0 1 0 8 a 5 4 0 0 1 0 8 a 5 4 0 0 1 0 8`}
      fill="none"
      stroke="#34D399"
      strokeWidth="1.7"
    />
    <text x={x + 10} y={y + 10} fill="#CBD5E1" fontSize="9" fontFamily="monospace">
      {label}
    </text>
    <text x={x + 10} y={y + 20} fill="#34D399" fontSize="8.5" fontFamily="monospace">
      {value}
    </text>
  </g>
);

export const CircuitSchematic: React.FC<CircuitSchematicProps> = ({ params }) => {
  const rTxt = formatOhm(params.rOhm);
  const r2Txt = formatOhm(params.r2Ohm);
  const cTxt = formatFarad(params.cFarad);
  const c2Txt = formatFarad(params.c2Farad);
  const lTxt = formatHenry(params.lHenry);

  return (
    <div className="rounded-md bg-[#0B0E14] border border-slate-800/90 p-1.5">
      <svg viewBox="0 0 260 112" className="w-full h-28 block">
        {/* Input / Output labels */}
        <circle cx="18" cy="40" r="3" fill="#22D3EE" />
        <text x="18" y="29" textAnchor="middle" fill="#22D3EE" fontSize="9.5" fontFamily="monospace">
          Vin
        </text>

        <circle cx="240" cy="40" r="3" fill="#F59E0B" />
        <text x="240" y="29" textAnchor="middle" fill="#F59E0B" fontSize="9.5" fontFamily="monospace">
          Vout
        </text>

        {params.topology === 'rc-lp' && (
          <g stroke="#64748B" strokeWidth="1.4">
            <line x1="21" y1="40" x2="72" y2="40" />
            <line x1="106" y1="40" x2="237" y2="40" />
            <line x1="164" y1="40" x2="164" y2="62" />
            <line x1="164" y1="69" x2="164" y2="88" />
            <circle cx="164" cy="40" r="2.2" fill="#94A3B8" stroke="none" />
            <HResistor x={72} y={40} label="R" value={rTxt} />
            <VCapacitor x={164} y={62} label="C" value={cTxt} />
            <Ground x={164} y={88} />
          </g>
        )}

        {params.topology === 'rc-hp' && (
          <g stroke="#64748B" strokeWidth="1.4">
            <line x1="21" y1="40" x2="88" y2="40" />
            <line x1="95" y1="40" x2="237" y2="40" />
            <line x1="164" y1="40" x2="164" y2="54" />
            <line x1="164" y1="82" x2="164" y2="90" />
            <circle cx="164" cy="40" r="2.2" fill="#94A3B8" stroke="none" />
            <HCapacitor x={88} y={40} label="C" value={cTxt} />
            <VResistor x={164} y={54} label="R" value={rTxt} />
            <Ground x={164} y={90} />
          </g>
        )}

        {params.topology === 'rlc-lp' && (
          <g stroke="#64748B" strokeWidth="1.4">
            <line x1="21" y1="40" x2="46" y2="40" />
            <line x1="80" y1="40" x2="104" y2="40" />
            <line x1="140" y1="40" x2="237" y2="40" />
            <line x1="176" y1="40" x2="176" y2="62" />
            <line x1="176" y1="69" x2="176" y2="88" />
            <circle cx="176" cy="40" r="2.2" fill="#94A3B8" stroke="none" />
            <HResistor x={46} y={40} label="R" value={rTxt} />
            <HInductor x={104} y={40} label="L" value={lTxt} />
            <VCapacitor x={176} y={62} label="C" value={cTxt} />
            <Ground x={176} y={88} />
          </g>
        )}

        {params.topology === 'rlc-bp' && (
          <g stroke="#64748B" strokeWidth="1.4">
            <line x1="21" y1="40" x2="48" y2="40" />
            <line x1="84" y1="40" x2="112" y2="40" />
            <line x1="119" y1="40" x2="237" y2="40" />
            <line x1="176" y1="40" x2="176" y2="54" />
            <line x1="176" y1="82" x2="176" y2="90" />
            <circle cx="176" cy="40" r="2.2" fill="#94A3B8" stroke="none" />
            <HInductor x={48} y={40} label="L" value={lTxt} />
            <HCapacitor x={112} y={40} label="C" value={cTxt} />
            <VResistor x={176} y={54} label="R" value={rTxt} />
            <Ground x={176} y={90} />
          </g>
        )}

        {params.topology === 'rlc-bs' && (
          <g stroke="#64748B" strokeWidth="1.4">
            <line x1="21" y1="40" x2="62" y2="40" />
            <line x1="96" y1="40" x2="237" y2="40" />
            <line x1="164" y1="40" x2="164" y2="48" />
            <line x1="164" y1="72" x2="164" y2="79" />
            <line x1="164" y1="86" x2="164" y2="92" />
            <circle cx="164" cy="40" r="2.2" fill="#94A3B8" stroke="none" />
            <HResistor x={62} y={40} label="R" value={rTxt} />
            <VInductor x={164} y={48} label="L" value={lTxt} />
            <VCapacitor x={164} y={79} label="C" value={cTxt} />
            <Ground x={164} y={92} />
          </g>
        )}

        {params.topology === 'sallen-key-lp' && (
          <g stroke="#64748B" strokeWidth="1.3">
            {/* Vin -> R1 -> node A -> R2 -> node B -> OpAmp+ */}
            <line x1="21" y1="40" x2="38" y2="40" />
            <line x1="72" y1="40" x2="94" y2="40" />
            <line x1="128" y1="40" x2="166" y2="40" />
            {/* C2 to GND */}
            <line x1="146" y1="40" x2="146" y2="66" />
            <line x1="146" y1="73" x2="146" y2="90" />
            <circle cx="146" cy="40" r="2.2" fill="#94A3B8" stroke="none" />
            {/* C1 feedback from node A (x=83) over top to Vout (x=218) */}
            <line x1="83" y1="40" x2="83" y2="14" />
            <line x1="83" y1="14" x2="142" y2="14" />
            <line x1="149" y1="14" x2="218" y2="14" />
            <line x1="218" y1="14" x2="218" y2="40" />
            <circle cx="83" cy="40" r="2.2" fill="#94A3B8" stroke="none" />
            <circle cx="218" cy="40" r="2.2" fill="#94A3B8" stroke="none" />
            {/* Op-Amp unity buffer */}
            <polygon
              points="166,28 166,64 202,46"
              fill="#131A27"
              stroke="#A78BFA"
              strokeWidth="1.5"
            />
            <text x="171" y="42" fill="#CBD5E1" fontSize="9" fontFamily="monospace" stroke="none">
              +
            </text>
            <text x="171" y="56" fill="#CBD5E1" fontSize="9" fontFamily="monospace" stroke="none">
              -
            </text>
            <line x1="202" y1="46" x2="218" y2="46" />
            <line x1="218" y1="40" x2="237" y2="40" />
            <line x1="218" y1="46" x2="218" y2="74" />
            <line x1="218" y1="74" x2="156" y2="74" />
            <line x1="156" y1="74" x2="156" y2="54" />
            <line x1="156" y1="54" x2="166" y2="54" />

            <HResistor x={38} y={40} label="R1" value={rTxt} />
            <HResistor x={94} y={40} label="R2" value={r2Txt} />
            <HCapacitor x={142} y={14} label="C1" value={cTxt} />
            <VCapacitor x={146} y={66} label="C2" value={c2Txt} />
            <Ground x={146} y={90} />
          </g>
        )}
      </svg>
    </div>
  );
};
