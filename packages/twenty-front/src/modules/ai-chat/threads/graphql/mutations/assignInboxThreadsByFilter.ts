import { gql } from '@apollo/client';

export const ASSIGN_INBOX_THREADS_BY_FILTER = gql`
  mutation AssignAgentChatThreadsByFilter(
    $assigneeWorkspaceMemberId: UUID
    $filter: JSON!
  ) {
    skippedCount: assignAgentChatThreadsByFilter(
      assigneeWorkspaceMemberId: $assigneeWorkspaceMemberId
      filter: $filter
    )
  }
`;
