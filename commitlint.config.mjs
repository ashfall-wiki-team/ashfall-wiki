// Commit format: type(scope): summary, where scope is a task ID from docs/plan.md
// (for example P0.3 or P1.4e), or one of the extra scopes below.
const TASK_ID = /^P\d+\.\d+[a-z]?$/
const EXTRA_SCOPES = ['deps', 'plan']

const config = {
  extends: ['@commitlint/config-conventional'],
  plugins: [
    {
      rules: {
        'scope-task-id': ({ scope }) => {
          const valid = Boolean(scope) && (TASK_ID.test(scope) || EXTRA_SCOPES.includes(scope))
          return [
            valid,
            `scope must be a task ID such as P0.3 or P1.4e, or one of: ${EXTRA_SCOPES.join(', ')}`,
          ]
        },
      },
    },
  ],
  rules: {
    // Task IDs start with an upper-case P.
    'scope-case': [0],
    'scope-empty': [2, 'never'],
    'scope-task-id': [2, 'always'],
  },
}

export default config
