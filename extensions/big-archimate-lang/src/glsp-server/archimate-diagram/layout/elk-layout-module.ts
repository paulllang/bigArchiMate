import { ElementFilter, ElkFactory, ElkLayoutModule, GlspElkLayoutEngine, LayoutConfigurator } from '@eclipse-glsp/layout-elk';
import { BindingTarget, ModelState } from '@eclipse-glsp/server';
import { injectable } from 'inversify';
import { ArchiMateElkLayoutEngine } from './elk-layout-engine.js';

/**
 * This subclass exists solely to tell Inversify to instantiate
 * {@link ArchiMateElkLayoutEngine} instead of the default {@link GlspElkLayoutEngine}.
 */
@injectable()
export class ArchiMateElkLayoutModule extends ElkLayoutModule {
   protected override bindGlspElkLayoutEngine(): BindingTarget<GlspElkLayoutEngine> {
      return {
         dynamicValue: ctx => {
            const factory = ctx.container.get<ElkFactory>(ElkFactory);
            const filter = ctx.container.get<ElementFilter>(ElementFilter);
            const configurator = ctx.container.get<LayoutConfigurator>(LayoutConfigurator);
            const modelState = ctx.container.get<ModelState>(ModelState);
            return new ArchiMateElkLayoutEngine(factory, filter, configurator, modelState);
         }
      };
   }
}
