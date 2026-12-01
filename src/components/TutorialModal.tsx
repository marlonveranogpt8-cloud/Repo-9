import React, { useState } from 'react';
import {
  Award,
  ChevronRight,
  Coins,
  Flame,
  Gamepad2,
  HandMetal,
  Move,
  Shield,
  Sparkles,
  Swords,
  X,
} from 'lucide-react';
import { FIGHTERS, FIGHTER_BY_ID, type FighterId } from '../shared/gameData.ts';
import { soundEngine } from '../game/soundEngine.ts';

interface TutorialModalProps {
  open: boolean;
  onCompleteTutorial: (rewardCoins: number) => void;
  onClose: () => void;
}

interface TutorialStep {
  title: string;
  subtitle: string;
  description: string;
  icon: React.ComponentType<{ className?: string }>;
  tip: string;
}

const TUTORIAL_STEPS: TutorialStep[] = [
  {
    title: '1. Movement & Dashing',
    subtitle: 'Master the Arena Floor',
    description:
      'Use the virtual left joystick or WASD / Arrow keys to move smoothly across 3D stages. Tap the Dash button (or press Space / Shift) to execute a swift directional dodge and evade enemy strikes instantly.',
    icon: Move,
    tip: 'Tip: Dashing grants brief invulnerability frames to slice right through opponent projectiles!',
  },
  {
    title: '2. Blocking & Parrying',
    subtitle: 'Defend Your Guard',
    description:
      'Press and hold the Guard button (or Spacebar) to raise your energy shield and absorb incoming damage. Tap Guard right as an enemy strike lands to trigger a Perfect Parry, stunning your attacker.',
    icon: Shield,
    tip: 'Tip: Holding block drains stamina over time—release guard to regenerate stamina quickly.',
  },
  {
    title: '3. Grabbing & Combat M1',
    subtitle: 'Break Their Defense',
    description:
      'Press the Attack button (M1) for fluid combo strings. If an opponent is holding guard persistently, use the Grab button to bypass their block and slam them into the arena floor.',
    icon: Swords,
    tip: 'Tip: Chain M1 melee attacks into heavy ability finishers for maximum combo damage.',
  },
  {
    title: '4. Skills & Dragging',
    subtitle: 'Unleash Special Abilities',
    description:
      'Your right HUD panel displays your fighter-specific abilities (Prime teleport slices, JM wind surges, Khen solar flares, etc.). Tap or drag skill buttons to target enemies with precision.',
    icon: Sparkles,
    tip: 'Tip: Each skill has a cooldown—manage your ability rotation for optimal DPS.',
  },
  {
    title: '5. Awakening & Domain Expansion',
    subtitle: 'Ascend & Dominate',
    description:
      'Collect gold Awakening Orbs in the arena or deal damage to charge your Ultimate meter. Once full, trigger your ultimate domain expansion to trap opponents and turn the tide of battle!',
    icon: Flame,
    tip: 'Tip: Winning the tutorial grants 5,000 Bonus Coins instantly to unlock legendary skins!',
  },
];

export const TutorialModal: React.FC<TutorialModalProps> = ({
  open,
  onCompleteTutorial,
  onClose,
}) => {
  const [stepIndex, setStepIndex] = useState(0);
  const [selectedFighterId, setSelectedFighterId] = useState<FighterId>('jm');
  const [claiming, setClaiming] = useState(false);

  if (!open) return null;

  const currentStep = TUTORIAL_STEPS[stepIndex];
  const isLastStep = stepIndex === TUTORIAL_STEPS.length - 1;
  const StepIcon = currentStep.icon;

  const handleNext = () => {
    soundEngine.play('uiSelect');
    if (isLastStep) {
      setClaiming(true);
      setTimeout(() => {
        onCompleteTutorial(5000);
        setClaiming(false);
        setStepIndex(0);
        onClose();
      }, 600);
    } else {
      setStepIndex((i) => Math.min(TUTORIAL_STEPS.length - 1, i + 1));
    }
  };

  const handlePrev = () => {
    soundEngine.play('uiClick');
    setStepIndex((i) => Math.max(0, i - 1));
  };

  return (
    <div
      data-testid="tutorial-modal"
      className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-md flex items-center justify-center p-3 sm:p-6 animate-fade-in"
    >
      <div
        className="w-full max-w-2xl max-h-[92dvh] overflow-y-auto rounded-3xl bg-[#f1f5f9] border-2 border-amber-400 shadow-2xl flex flex-col text-slate-900 animate-modal-pop"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-4 py-3 sm:px-6 sm:py-4 bg-white border-b border-slate-200 flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-10 h-10 rounded-2xl bg-amber-400 border border-amber-500 text-slate-950 flex items-center justify-center shadow-sm shrink-0">
              <Gamepad2 className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="font-display font-bold text-base sm:text-lg text-slate-950 leading-tight truncate">
                FIGHTER TRAINING DOJO
              </h2>
              <p className="text-xs text-slate-500 font-medium truncate">
                Complete tutorial to earn <strong className="text-amber-700">+5,000 Coins</strong>
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              soundEngine.play('uiClick');
              onClose();
            }}
            className="w-9 h-9 rounded-xl bg-slate-100 hover:bg-slate-200 border border-slate-300 text-slate-700 flex items-center justify-center cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Step Progress Bar */}
        <div className="px-4 sm:px-6 pt-3 bg-white border-b border-slate-200 flex items-center gap-1.5 shrink-0">
          {TUTORIAL_STEPS.map((st, i) => (
            <button
              key={st.title}
              type="button"
              onClick={() => {
                soundEngine.play('uiClick');
                setStepIndex(i);
              }}
              className={`flex-1 h-2 rounded-full transition cursor-pointer ${
                i <= stepIndex ? 'bg-amber-500' : 'bg-slate-200'
              }`}
              title={st.title}
            />
          ))}
        </div>

        {/* Content Body */}
        <div className="p-4 sm:p-6 space-y-4 flex-1 min-h-0">
          {/* Character Pick on Step 1 */}
          {stepIndex === 0 && (
            <div className="rounded-2xl bg-white border border-slate-200 p-3 sm:p-4 space-y-2.5">
              <div className="text-xs font-display font-bold uppercase tracking-wider text-slate-700">
                Choose Your Training Fighter
              </div>
              <div className="grid grid-cols-5 gap-1.5">
                {FIGHTERS.map((f) => {
                  const selected = selectedFighterId === f.id;
                  return (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => {
                        soundEngine.play('uiSelect');
                        setSelectedFighterId(f.id);
                      }}
                      className={`py-2 px-1 rounded-xl border text-[11px] font-display font-bold uppercase transition cursor-pointer flex flex-col items-center gap-1 ${
                        selected
                          ? 'bg-slate-900 text-white border-amber-400 shadow-md scale-105'
                          : 'bg-slate-50 text-slate-700 border-slate-300 hover:bg-slate-100'
                      }`}
                    >
                      <span className="w-2.5 h-2.5 rounded-full bg-amber-400 shrink-0" />
                      <span className="truncate w-full">{f.name}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Active Step Card */}
          <div className="rounded-2xl bg-white border border-slate-200 p-5 sm:p-6 space-y-4 shadow-sm">
            <div className="flex items-center gap-3">
              <div className="w-12 h-12 rounded-2xl bg-sky-100 border border-sky-300 text-sky-700 flex items-center justify-center shrink-0">
                <StepIcon className="w-6 h-6" />
              </div>
              <div>
                <div className="text-xs font-display font-bold uppercase tracking-widest text-amber-700">
                  {currentStep.subtitle}
                </div>
                <h3 className="font-display font-bold text-lg sm:text-xl text-slate-950">
                  {currentStep.title}
                </h3>
              </div>
            </div>

            <p className="text-xs sm:text-sm text-slate-700 leading-relaxed">
              {currentStep.description}
            </p>

            <div className="rounded-xl bg-amber-50 border border-amber-300 px-3.5 py-2.5 flex items-start gap-2.5 text-xs text-amber-950 font-medium">
              <Sparkles className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
              <span>{currentStep.tip}</span>
            </div>
          </div>
        </div>

        {/* Footer Actions */}
        <div className="px-4 py-3 sm:px-6 sm:py-4 bg-white border-t border-slate-200 flex items-center justify-between gap-3 shrink-0">
          <button
            type="button"
            disabled={stepIndex === 0}
            onClick={handlePrev}
            className="min-h-[38px] px-4 rounded-xl bg-slate-100 hover:bg-slate-200 disabled:opacity-40 border border-slate-300 text-slate-700 font-display font-bold text-xs cursor-pointer"
          >
            Previous
          </button>

          <div className="text-xs font-mono-num font-bold text-slate-500">
            Step {stepIndex + 1} of {TUTORIAL_STEPS.length}
          </div>

          <button
            type="button"
            data-testid="tutorial-next-btn"
            disabled={claiming}
            onClick={handleNext}
            className="min-h-[40px] px-6 rounded-xl bg-amber-400 hover:bg-amber-300 border border-amber-500 text-slate-950 font-display font-bold text-xs sm:text-sm flex items-center gap-1.5 cursor-pointer shadow-sm"
          >
            <span>{isLastStep ? (claiming ? 'Claiming 5,000 Coins...' : 'Finish & Claim 5k Coins') : 'Next'}</span>
            {!isLastStep && <ChevronRight className="w-4 h-4" />}
            {isLastStep && <Coins className="w-4 h-4 text-amber-900" />}
          </button>
        </div>
      </div>
    </div>
  );
};
