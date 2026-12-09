/**
 * The version of door 1's protocol, and how a client says which versions it
 * works with. The protocol is the method names, their inputs and outputs, the
 * events and the host requests. Its major number changes when a client built
 * against the earlier one would misread or fail; its minor number when
 * something is added that an earlier client can ignore.
 */
export declare const PROTOCOL_VERSION = "1.1.0";
type Version = [number, number, number];
/** "1.2.3" (a leading "v" and a pre-release or build suffix are allowed) as numbers, or null. */
export declare function parseVersion(text: string): Version | null;
/**
 * Whether a version lies in a range. A range is one or more comparators joined
 * by spaces, all of which must hold: "=1.2.3" or "1.2.3", ">=1.2.0", ">1.2.0",
 * "<2.0.0", "<=2.0.0", "^1.2.0" (same major; for 0.x, same minor) and "~1.2.0"
 * (same minor). "||" joins ranges of which one must hold. A version or range
 * that does not read is not satisfied.
 */
export declare function satisfies(version: string, range: string): boolean;
/** What a client needs of the engine it connects to. */
export type Needs = {
    engine: string;
    protocol: string;
};
/** What an engine says of itself (operation system.version). */
export type EngineVersion = {
    engine: string;
    protocol: string;
    build: string;
    node: string;
};
/** Which of a client's needs an engine does not meet; empty when it meets them all. */
export declare function unmetNeeds(needs: Needs, running: Pick<EngineVersion, "engine" | "protocol">): ("engine" | "protocol")[];
export {};
