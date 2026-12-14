// Every group of settings, so the checks in settings.test.ts and the gallery page see them all.
// A new group of settings is added here.
import { LAYER } from "./layer";
import { NETWORK } from "./network";
import type { SettingSpec } from "./spec";
import { OBJECTIVE } from "./objectives";
import { TRAIN } from "./train";

export const ALL_SETTINGS: Record<string, Record<string, SettingSpec>> = { network: NETWORK, layer: LAYER, train: TRAIN, objective: OBJECTIVE };
