interface StepProgressProps {
  currentStep: number;
  totalSteps: number;
  stepTitle?: string;
}

export function StepProgress({ currentStep, totalSteps, stepTitle }: StepProgressProps) {
  return (
    <div className="w-full space-y-2.5">
      <div className="flex items-center justify-between text-xs font-medium">
        <span className="text-[#76768C] dark:text-[#9898B0] tabular-nums">
          Step {currentStep} of {totalSteps}
        </span>
        {stepTitle && (
          <span className="font-semibold text-[#111118] dark:text-[#F5F5FA] truncate max-w-[65%]">
            {stepTitle}
          </span>
        )}
      </div>

      <div
        role="progressbar"
        aria-valuenow={currentStep}
        aria-valuemin={1}
        aria-valuemax={totalSteps}
        aria-label={`Sign-up progress: step ${currentStep} of ${totalSteps}`}
        className="grid gap-1.5"
        style={{ gridTemplateColumns: `repeat(${totalSteps}, minmax(0, 1fr))` }}
      >
        {Array.from({ length: totalSteps }).map((_, idx) => {
          const stepNumber = idx + 1;
          const active = stepNumber <= currentStep;
          return (
            <div
              key={stepNumber}
              className="h-1.5 overflow-hidden rounded-full bg-black/8 dark:bg-white/12"
            >
              <div
                className={`h-full w-full rounded-full transition-opacity duration-200 ${
                  active ? 'bg-brand-gradient opacity-100' : 'opacity-0'
                }`}
              />
            </div>
          );
        })}
      </div>
    </div>
  );
}
