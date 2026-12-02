/********************************************************************************
 * Copyright (c) 2026 EclipseSource and others.
 *
 * This program and the accompanying materials are made available under the
 * terms of the Eclipse Public License v. 2.0 which is available at
 * http://www.eclipse.org/legal/epl-2.0.
 *
 * This Source Code may also be made available under the following Secondary
 * Licenses when the conditions for such availability set forth in the Eclipse
 * Public License v. 2.0 are satisfied: GNU General Public License, version 2
 * with the GNU Classpath Exception which is available at
 * https://www.gnu.org/software/classpath/license.html.
 *
 * SPDX-License-Identifier: EPL-2.0 OR GPL-2.0 WITH Classpath-exception-2.0
 ********************************************************************************/

import { LayoutMcpToolHandler } from '@eclipse-glsp/server-mcp';
import { injectable } from 'inversify';

/**
 * Simply overrides the description of the default LayoutMcpToolHandler to adapt it to bigArchiMate's use case.
 */
@injectable()
export class ArchiMateLayoutMcpToolHandler extends LayoutMcpToolHandler {
   override readonly description =
      "Triggers automatic layouting of the given session's diagram, repositioning all nodes " +
      "and rerouting all edges according to ArchiMate's layered hierarchy " +
      '(Motivation -> Strategy -> Business -> Application -> Technology -> Implementation & Migration). ' +
      'Always call this at the end of a turn after adding new nodes to the diagram, or when explicitly requested by the user.';
}
