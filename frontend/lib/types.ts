export type ItemType = "lost" | "found";
export type ItemStatus = "open" | "resolved";

export interface Item {
  id: number;
  type: ItemType;
  title: string;
  description: string;
  location: string;
  contact: string;
  status: ItemStatus;
  photoUrl: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ItemList {
  items: Item[];
  total: number;
}

export interface CreatedItem {
  item: Item;
  editToken: string;
}

export interface InstanceInfo {
  instanceId: string;
  az: string;
  hostname: string;
}

export interface PresignResponse {
  url: string;
  fields: Record<string, string>;
  key: string;
  maxBytes: number;
}

export interface ItemInput {
  type: ItemType;
  title: string;
  description?: string;
  location: string;
  contact: string;
  photoKey?: string;
}

export type ItemPatch = Partial<
  Pick<Item, "title" | "description" | "location" | "contact" | "status"> & {
    photoKey: string;
  }
>;
