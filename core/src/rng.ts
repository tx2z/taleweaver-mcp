/** Source of randomness injected wherever dice are rolled. */
export interface Rng {
  /** Returns a uniformly distributed integer between `min` and `max`, both inclusive. */
  int(min: number, max: number): number;
}
