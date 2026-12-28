/** Hình nền thương hiệu của trang đăng nhập: sơ đồ một sợi lưới 22 kV cấp cho các KCN. Chỉ trang trí, không phải trạng thái thật. */
import { AREAS } from '../lib/pocketbase';

const Y_THANH_CAI = 96;
const X = (i: number) => 52 + i * 104;

export function LoginArt({ className = '' }: { className?: string }) {
  const cuoi = X(AREAS.length - 1);
  const giua = (X(0) + cuoi) / 2;
  return (
    <svg viewBox="0 0 520 290" className={className} fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
      {/* Nguồn → thanh cái */}
      <path d={`M${giua} 0V34M${giua} 50V${Y_THANH_CAI}`} opacity=".55" />
      <rect x={giua - 8} y={34} width={16} height={16} rx={2} opacity=".9" />
      <path d={`M${X(0) - 28} ${Y_THANH_CAI}H${cuoi + 28}`} strokeWidth="4" strokeLinecap="round" opacity=".9" />
      <text x={X(0) - 28} y={Y_THANH_CAI - 14} fill="currentColor" stroke="none" fontSize="13" fontWeight="600" opacity=".8">Lưới 22 kV</text>

      {/* Xuất tuyến: máy cắt, máy biến áp, phụ tải */}
      {AREAS.map((ten, i) => (
        <g key={ten}>
          <path d={`M${X(i)} ${Y_THANH_CAI}V128M${X(i)} 142V172M${X(i)} 215V240`} opacity=".45" />
          <rect x={X(i) - 7} y={128} width={14} height={14} rx={2} opacity=".85" />
          <circle cx={X(i)} cy={185} r={13} opacity=".85" />
          <circle cx={X(i)} cy={202} r={13} opacity=".85" />
          <path d={`M${X(i) - 6} 238L${X(i)} 248L${X(i) + 6} 238Z`} fill="currentColor" stroke="none" opacity=".7" />
          <text x={X(i)} y={272} textAnchor="middle" fill="currentColor" stroke="none" fontSize="13" fontWeight="600" opacity=".85">{ten.replace(/^KCN\s+/, '')}</text>
          <circle r={3} fill="currentColor" stroke="none" className="motion-reduce:hidden">
            <animateMotion dur="5s" begin={`-${i * 0.6}s`} repeatCount="indefinite" path={`M${giua} 0V${Y_THANH_CAI}H${X(i)}V238`} />
          </circle>
        </g>
      ))}
    </svg>
  );
}
