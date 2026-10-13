/**
 * Workspace names to build for a direct pack of `name`, every workspace `dependencies`/`devDependencies`
 * prerequisite before its dependents and `name` last. Peers are never traversed. Rejects a private
 * package, a dependency cycle, and a required workspace without a `build` script.
 */
export declare function designerBuildPlan(root: string, name: string): Promise<string[]>;
