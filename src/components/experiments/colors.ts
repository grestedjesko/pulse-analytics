// The control is gray and the challengers take the chart palette in order, so a
// variation keeps its color on every chart of an experiment.
export const variationColor = (index: number) =>
  index === 0 ? 'var(--series-control)' : `var(--series-${((index - 1) % 5) + 1})`;
