export interface LintRule {
  meta: {
    type: string;
    docs: { description: string };
    schema: unknown[];
  };
  create(context: { report(descriptor: { node: unknown; message: string }): void }): Record<
    string,
    (node: unknown) => void
  >;
}

declare const plugin: {
  meta: { name: string };
  rules: {
    'no-conditional-animate-presence': LintRule;
    'no-role-button': LintRule;
    'no-arbitrary-z-index': LintRule;
  };
};

export default plugin;
