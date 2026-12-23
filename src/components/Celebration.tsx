import type { Celebration } from '../lib/celebrate';

export interface Reward {
  id: number;
  xp: number;
  combo: number;
  celebration: Celebration;
}

const PIECES = Array.from({ length: 36 }, (_, index) => index);

export function RewardBurst({ reward }: { reward: Reward }) {
  return (
    <div className="reward" key={reward.id} aria-live="polite">
      <p className="reward-pop">
        <strong>+{reward.xp} XP</strong>
        {reward.celebration === 'goal' ? (
          <span>Objetivo do dia feito!</span>
        ) : reward.combo >= 2 ? (
          <span>{reward.combo} seguidas</span>
        ) : null}
      </p>
      {reward.celebration ? (
        <div className="confetti" aria-hidden="true">
          {PIECES.map((index) => (
            <i
              key={index}
              style={{
                left: `${(index * 37) % 100}%`,
                animationDelay: `${(index % 9) * 45}ms`,
              }}
            />
          ))}
        </div>
      ) : null}
    </div>
  );
}
