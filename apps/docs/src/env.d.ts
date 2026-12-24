// Copyright (c) The Conn3x Authors
// SPDX-License-Identifier: MPL-2.0

declare namespace App {
  interface Locals {
    // Set by src/routeData.ts: the docs' sections and which one this page is in.
    conn3xNav: {
      current: string;
      group?: { label: string; href: string };
      sections: { id: string; label: string; href: string; current: boolean }[];
    };
  }
}
