export type UUID = string;
export type ISODateString = string;
export type ThemeMode = 'light' | 'dark';

export interface PaginatedResult<T> {
  items: T[];
  total: number;
  hasMore: boolean;
  nextCursor?: string;
}

export interface ApiResponse<T> {
  data: T;
  timestamp: ISODateString;
  source: 'mock' | 'api';
}
