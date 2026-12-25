/**
 * @license
 * Copyright 2026 FOAM Foundation and contributors
 * SPDX-License-Identifier: Apache-2.0
 * http://www.apache.org/licenses/LICENSE-2.0
 */

foam.CLASS({
  package: 'com.foamdev.ailab.test',
  name: 'AILabTest',
  extends: 'foam.core.test.Test',

  javaImports: [
    'com.foamdev.ailab.*',
    'foam.dao.DAO',
    'foam.lang.X'
  ],

  methods: [
    {
      name: 'runTest',
      javaCode: `
        var aILab = new AILab();
        test ( aILab.getId() == 0, "ID empty before create");
        aILab = (AILab) ((DAO) x.get("aILabDAO")).put(aILab);
        test ( aILab.getId() != 0, "ID set after create");
      `
    }
  ]
});
