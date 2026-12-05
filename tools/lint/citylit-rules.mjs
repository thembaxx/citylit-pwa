function getTagName(node) {
  if (!node) return null;
  if (node.type === 'JSXIdentifier') return node.name;
  if (node.type === 'JSXMemberExpression') {
    const obj = getTagName(node.object);
    const prop = getTagName(node.property);
    return obj && prop ? `${obj}.${prop}` : null;
  }
  return null;
}

function getStringLiteralValue(attrValue) {
  if (!attrValue) return null;
  if (attrValue.type === 'Literal' && typeof attrValue.value === 'string') {
    return attrValue.value;
  }
  if (
    attrValue.type === 'JSXExpressionContainer' &&
    attrValue.expression.type === 'Literal' &&
    typeof attrValue.expression.value === 'string'
  ) {
    return attrValue.expression.value;
  }
  return null;
}

export default {
  meta: {
    name: 'citylit',
  },
  rules: {
    'no-conditional-animate-presence': {
      meta: {
        type: 'problem',
        docs: {
          description:
            'Keep AnimatePresence mounted and place conditional rendering inside it so exit transitions run.',
        },
        schema: [],
      },
      create(context) {
        return {
          JSXElement(node) {
            if (getTagName(node.openingElement.name) !== 'AnimatePresence') return;
            const parent = node.parent;
            if (!parent) return;
            if (
              parent.type === 'LogicalExpression' ||
              parent.type === 'ConditionalExpression' ||
              (parent.type === 'JSXExpressionContainer' &&
                (parent.expression.type === 'LogicalExpression' ||
                  parent.expression.type === 'ConditionalExpression'))
            ) {
              context.report({
                node: node.openingElement,
                message:
                  'AnimatePresence must outlive its conditional child: keep <AnimatePresence> mounted and move the condition inside it.',
              });
            }
          },
        };
      },
    },

    'no-role-button': {
      meta: {
        type: 'problem',
        docs: {
          description:
            'Use a native <button type="button"> or shared UI primitive instead of role="button".',
        },
        schema: [],
      },
      create(context) {
        return {
          JSXOpeningElement(node) {
            const tag = getTagName(node.name);
            if (tag === 'button' || tag === 'm.button') return;
            for (const attr of node.attributes) {
              if (
                attr.type === 'JSXAttribute' &&
                attr.name.type === 'JSXIdentifier' &&
                attr.name.name === 'role' &&
                getStringLiteralValue(attr.value) === 'button'
              ) {
                context.report({
                  node: attr,
                  message: `Use a native <button type="button"> instead of <${tag ?? 'element'} role="button">.`,
                });
              }
            }
          },
        };
      },
    },

    'no-arbitrary-z-index': {
      meta: {
        type: 'suggestion',
        docs: {
          description:
            'Use the Z stacking ladder in src/lib/motion.ts (z-10..z-60) instead of arbitrary z-[...] classes.',
        },
        schema: [],
      },
      create(context) {
        const pattern = /(?:^|\s)z-\[[^\]]+\]/;
        return {
          JSXAttribute(node) {
            if (node.name.type !== 'JSXIdentifier' || node.name.name !== 'className') return;
            const str = getStringLiteralValue(node.value);
            if (str && pattern.test(str)) {
              context.report({
                node,
                message: 'Avoid arbitrary z-[...] classes; use the Z ladder in src/lib/motion.ts.',
              });
              return;
            }
            if (
              node.value?.type === 'JSXExpressionContainer' &&
              node.value.expression.type === 'TemplateLiteral'
            ) {
              for (const quasi of node.value.expression.quasis) {
                if (pattern.test(quasi.value.raw)) {
                  context.report({
                    node,
                    message:
                      'Avoid arbitrary z-[...] classes; use the Z ladder in src/lib/motion.ts.',
                  });
                  return;
                }
              }
            }
          },
        };
      },
    },
  },
};
