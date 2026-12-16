import { parse } from 'graphql';

export const ASSIGN_INBOX_THREADS_BY_FILTER = parse(`
  mutation AssignAgentChatThreadsByFilter($filter: JSON!, $assigneeWorkspaceMemberId: UUID) {
    skippedCount: assignAgentChatThreadsByFilter(
      filter: $filter
      assigneeWorkspaceMemberId: $assigneeWorkspaceMemberId
    )
  }
`);
