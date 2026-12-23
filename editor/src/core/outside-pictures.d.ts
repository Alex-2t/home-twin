import type {OutsidePlace} from './outside-view.ts';

/** Each view's pictures as data URLs: by day, its sky see-through, and the lights there at night. */
export declare const OUTSIDE_PICTURES: Record<OutsidePlace, {view: string; lights: string}>;
