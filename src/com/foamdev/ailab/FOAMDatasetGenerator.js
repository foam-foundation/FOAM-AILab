/**
 * @license
 * Copyright 2026 FOAM Foundation and contributors
 * SPDX-License-Identifier: Apache-2.0
 * http://www.apache.org/licenses/LICENSE-2.0
 */

foam.CLASS({
  package: 'com.foamdev.ailab',
  name: 'FOAMDatasetGenerator',
  extends: 'foam.core.ai.dataset.AbstractDatasetGenerator',

  documentation: `
    Client-side companion for the handwritten FOAMDatasetGenerator.java, so
    the browser knows the class when a job with this generator reaches it
    from jobDAO.
  `
});
