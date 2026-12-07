/**
 * Abstract user permission resolver
 */
class AbstractUserPermission {

  constructor({userId, storageService}) {
    this.userId = userId;
    this.changes = [];
    this.storageService = storageService;
  }

  allow(p) {
    this.changes.push(Object.assign({changeType: 'allow'}, p));
    return this;
  }

  deny(p) {
    this.changes.push(Object.assign({changeType: 'deny'}, p))
    return this;
  }

  async getPermissions(resourceType = null, resourceId = null) {
    throw new Error("not implemented yet");
  }

  async apply() {
    throw new Error("not implemented yet");
  }
}

class UserPermissionMemory extends AbstractUserPermission {
  async getPermissions(resourceType = null, resourceId = null) {
    return [...this.storageService.values()]
      .filter(record => record.userId === this.userId
        && (resourceType === null || record.resourceType === resourceType)
        && (resourceId === null || record.resourceId === resourceId))
      .map(record => ({...record, permissions: [...record.permissions]}));
  }

  async apply() {
    while (this.changes.length) {
      const {changeType, resourceType, resourceId, permissions} = this.changes[0];
      const key = JSON.stringify([this.userId, resourceType, resourceId]);
      const current = this.storageService.get(key);
      if (changeType === 'allow') {
        this.storageService.set(key, {
          userId: this.userId, resourceType, resourceId,
          permissions: [...new Set([...(current?.permissions || []), ...permissions])]
        });
      } else if (current) {
        current.permissions = current.permissions.filter(permission => !permissions.includes(permission));
      }
      this.changes.shift();
    }
  }
}

/**
 * Mongoose backed user permission resolver
 */
class UserPermissionMongoose extends AbstractUserPermission {
  
  constructor({userId, storageService}) {
    super({userId, storageService});

    // init models
    this.mongoose = this.storageService.mongoose;
    this.models = {};
    this.models.UserPermissions = this.mongoose.models.authz_user_permissions || this.mongoose.model('authz_user_permissions', {
      userId: { type: String, index: true },
      resourceType: { type: String, index: true },
      resourceId: { type: String, index: true },
      permissions: { type: Array, index: true },
      groups: { type: Array, index: true }
    });
    this.models.GroupPermissions = this.mongoose.models.authz_group_permissions || this.mongoose.model('authz_group_permissions', {
      groupId: { type: String, index: true },
      resourceType: { type: String, index: true },
      resourceId: { type: String, index: true },
      permissions: { type: Array, index: true },
      users: { type: Array, index: true }
    });
  }

  async getPermissions(resourceType = null, resourceId = null) {
    const selector  = {
      userId: this.userId
    };
    if (resourceType)
      selector.resourceType = resourceType;
    if (resourceId)
      selector.resourceId = resourceId;
    
    return this.models.UserPermissions.find(selector).exec();
  }

  async apply() {
    while (this.changes.length) {
      const change = this.changes[0];
      const selector = {
        userId: this.userId,
        resourceType: change.resourceType,
        resourceId: change.resourceId
      };
      if (change.changeType === 'allow') {
        await this.models.UserPermissions.updateOne(
          selector, { $addToSet: { permissions: { $each: change.permissions } } }, { upsert: true }
        ).exec();
      } else {
        await this.models.UserPermissions.updateOne(
          selector, { $pullAll: { permissions: change.permissions } }
        ).exec();
      }
      this.changes.shift();
    }
  }
}

/**
 * Authorization service
 */
class Authorize {

  /**
   * Ctor
   *
   * @param {Object} svcs - DI container services
   */
  constructor(svcs) {
    this.config = svcs.config.get('authorize') || {};
    const storageServiceName = this.config.storageService || 'memory';
    switch (storageServiceName) {
      case 'memory':
        this.storageService = new Map();
        this.UserPermissionClass = UserPermissionMemory;
        break;
      // mongoose storage
      case 'mongoose':
        this.storageService = svcs.mongoose;
        this.UserPermissionClass = UserPermissionMongoose;
        // TODO: this.GroupPermissionClass = GroupPermissionMongoose;
      break;
      default:
        throw new Error(`authorize requires a supported storage service, ${storageServiceName} is not supported`);
      break;
    }
  }

  /**
   * Returns user permission resolver
   *
   * @param {String}
   */
  user(userId) {
    const tx = new this.UserPermissionClass({userId, storageService: this.storageService});
    return tx;
  }

  /**
   * Returns group permission resolver
   *
   * @param {String}
   */
  group(groupId) {
    throw new Error(`not implemented yet`);
    //const tx = new this.GroupPermissionClass({userId, models: this.models});
    //return tx;
  }

  register() {
    return [];
  }
}

module.exports = Authorize;