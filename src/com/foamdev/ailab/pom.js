/**
 * @license
 * Copyright 2026 FOAM Foundation and contributors
 * SPDX-License-Identifier: Apache-2.0
 * http://www.apache.org/licenses/LICENSE-2.0
 */

foam.POM({
  name: 'aILab',
  projects: [
    { name: 'test/pom',                 flags: 'test' }
  ],
  files: [
    { name: 'AILab',                  flags: 'js|java' },
    { name: 'FOAMDatasetGenerator',   flags: 'js' }
  ],
  javaFiles: [
    { name: 'DocChunkParser' },
    { name: 'ModelChunkParser' },
    { name: 'FOAMDatasetGenerator' }
  ]
});
